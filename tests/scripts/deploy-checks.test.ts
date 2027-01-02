import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { planRelease } from '../../scripts/plan-release.mjs';
import { checkLiveSite, ROUTES } from '../../scripts/check-live-site.mjs';
import { latestVersion } from '../../scripts/lib/version.mjs';

describe('asset publication', () => {
  const steps = parse(readFileSync('.github/workflows/deploy.yml', 'utf8')).jobs.deploy.steps;
  const publish = steps.find((step: { run?: string }) => step.run?.includes('aws s3 sync')).run;

  function upload(directory?: string) {
    const cwd = mkdtempSync(join(tmpdir(), 'publish-assets-'));
    try {
      if (directory) mkdirSync(join(cwd, directory), { recursive: true });
      // Only mandatory uploads succeed. No real AWS commands or credentials.
      const stub = 'aws() { [[ "$3" == build/client/assets/ || "$3" == public/images/ ]]; }';
      return spawnSync('bash', ['-eo', 'pipefail', '-c', `${stub}\n${publish}`], {
        cwd,
        env: { PATH: process.env.PATH },
      }).status;
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }

  it('skips missing optional directories', () => {
    expect(upload()).toBe(0);
  });

  it.each([
    'build/client/fonts/',
    'public/images/models/',
    'public/images/pizza-rating/',
    'public/images/og/projects/',
  ])('stops deployment when uploading %s fails', (directory) => {
    expect(upload(directory)).toBe(1);
  });
});

describe('release planning', () => {
  it('uses the next version without publishing', async () => {
    const release = vi.fn().mockResolvedValue({ nextRelease: { version: '5.63.0', notes: '### Fixes' } });
    expect(await planRelease('5.62.0', release)).toEqual({ version: '5.63.0', release: true, notes: '### Fixes' });
    expect(release).toHaveBeenCalledWith({ dryRun: true });
  });

  it('keeps the version for changes that do not release', async () => {
    expect(await planRelease('5.62.0', vi.fn().mockResolvedValue(false))).toEqual({
      version: '5.62.0',
      release: false,
    });
  });

  it('propagates planning failures so the build cannot silently use a wrong version', async () => {
    await expect(planRelease('5.62.0', vi.fn().mockRejectedValue(new Error('auth failed')))).rejects.toThrow(
      'auth failed',
    );
  });

  it('cannot tag before the build, deploy and live check succeed', () => {
    const workflow = parse(readFileSync('.github/workflows/deploy.yml', 'utf8'));
    const steps = workflow.jobs.deploy.steps;
    const index = (command: string) => steps.findIndex((step: any) => step.run?.includes(command));
    const release = index('npx semantic-release');
    expect(index('plan-release.mjs')).toBeLessThan(index('npm run build:arc'));
    expect(index('npm run build:arc')).toBeLessThan(index('arc -- deploy'));
    expect(index('arc -- deploy')).toBeLessThan(index('check-live-site.mjs'));
    expect(index('check-live-site.mjs')).toBeLessThan(release);
    for (const command of ['npm run build:arc', 'arc -- deploy', 'check-live-site.mjs', 'npx semantic-release']) {
      const step = steps[index(command)];
      expect(step['continue-on-error']).not.toBe(true);
      expect(step.if).toBeUndefined(); // default success() prevents running after a failure
    }
    expect(steps[index('npm run build:arc')].env.APP_VERSION).toBe('${{ steps.version.outputs.version }}');
    expect(workflow.env.HUSKY).toBe(0);
  });
});

describe('tag-only releases', () => {
  const { steps } = parse(readFileSync('.github/workflows/deploy.yml', 'utf8')).jobs.deploy;
  const script = (command: string) => steps.find((step: { run?: string }) => step.run?.includes(command)).run;

  /** A repository whose one commit carries the given tags. */
  function withRepo(tags: string[], check: (cwd: string) => void) {
    const cwd = mkdtempSync(join(tmpdir(), 'release-'));
    const git = (...args: string[]) => execFileSync('git', args, { cwd });
    try {
      git('init', '-q');
      git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'fix: one');
      for (const tag of tags) git('tag', tag);
      check(cwd);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }

  const run = (cwd: string, body: string, env = {}) =>
    spawnSync('bash', ['-eo', 'pipefail', '-c', body], {
      cwd,
      encoding: 'utf8',
      env: { PATH: process.env.PATH, RUNNER_TEMP: cwd, ...env },
    });

  it('never commits to main, which has required checks', () => {
    const { release } = JSON.parse(readFileSync('package.json', 'utf8'));
    expect(release.plugins).toEqual(['@semantic-release/commit-analyzer', '@semantic-release/release-notes-generator']);
  });

  it('reads the version from the newest release tag', () => {
    withRepo(['5.9.0', '5.10.0', 'v9.0.0', '6.0.0-beta.1'], (cwd) => expect(latestVersion(cwd)).toBe('5.10.0'));
    withRepo([], (cwd) => expect(latestVersion(cwd)).toBeUndefined());
  });

  it('fails the deploy when the deployed version got no tag', () => {
    const body = `npx() { :; }\n${script('npx semantic-release')}`;
    withRepo(['5.63.0'], (cwd) => {
      expect(run(cwd, body, { APP_VERSION: '5.63.0' }).status).toBe(0);
      expect(run(cwd, body, { APP_VERSION: '5.64.0' }).status).not.toBe(0);
    });
  });

  it('creates the GitHub Release once, with the planned notes when there are any', () => {
    const body = `gh() { [[ "$2" == view ]] && return "$VIEW"; echo "$@"; }\n${script('gh release create')}`;
    withRepo(['5.63.0'], (cwd) => {
      expect(run(cwd, body, { VIEW: '1' }).stdout).toContain(
        'create 5.63.0 --title 5.63.0 --verify-tag --generate-notes',
      );
      writeFileSync(join(cwd, 'release-notes.md'), '### Fixes');
      expect(run(cwd, body, { VIEW: '1' }).stdout).toContain(`--verify-tag --notes-file ${cwd}/release-notes.md`);
      expect(run(cwd, body, { VIEW: '0' }).stdout).toBe('');
    });
    withRepo([], (cwd) => expect(run(cwd, body, { VIEW: '1' })).toMatchObject({ status: 0, stdout: '' }));
  });
});

const html = '<html><body><footer>version: v5.63.0 · abcdef1</footer></body></html>';
const ok = (url: URL) => new Response(url.pathname === '/healthcheck' ? 'OK' : html);
const options = { version: '5.63.0', deploy: 'abcdef123456', delay: vi.fn(), log: vi.fn() };

describe('live bot checks', () => {
  it('checks every route with a bot user agent, deployment cache key and timeout', async () => {
    const fetchImpl = vi.fn().mockImplementation(ok);
    await checkLiveSite({ ...options, fetchImpl });
    expect(fetchImpl.mock.calls.map(([url]) => url.pathname)).toEqual(ROUTES);
    for (const [url, init] of fetchImpl.mock.calls) {
      expect(url.searchParams.get('deploy')).toBe('abcdef123456');
      expect(init.headers['User-Agent']).toContain('Googlebot');
      expect(init.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it('retries a transient Lambda failure', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response('Unavailable', { status: 503 }))
      .mockImplementation(ok);
    const delay = vi.fn();
    await checkLiveSite({ ...options, fetchImpl, delay });
    expect(delay).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledTimes(ROUTES.length + 1);
  });

  it.each([
    { response: () => new Response('missing', { status: 404 }), error: 'HTTP 404' },
    { response: () => new Response('<html><body>Error</body></html>'), error: 'Incomplete' },
    { response: () => new Response(html.replace('5.63.0', '5.62.0')), error: 'expected build' },
    { response: () => new Response(html.replace('abcdef1', 'aaaaaaa')), error: 'expected build' },
  ])('fails on a persistent bad page: $error', async ({ response, error }) => {
    const fetchImpl = vi.fn().mockImplementation(response);
    await expect(checkLiveSite({ ...options, fetchImpl, attempts: 2 })).rejects.toThrow(error);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('rejects a broken Redis even when the healthcheck status is 200', async () => {
    const fetchImpl = vi
      .fn()
      .mockImplementation((url: URL) => (url.pathname === '/healthcheck' ? new Response('Redis NOT READY') : ok(url)));
    await expect(checkLiveSite({ ...options, fetchImpl, attempts: 1 })).rejects.toThrow('Redis healthcheck');
  });
});
