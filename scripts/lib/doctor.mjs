// `npm run verify -- --doctor`: one read-only look at whether verification can
// run here, and whether a server already on the port is this checkout. It
// starts nothing, stops nothing and writes nothing.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import { answering } from './dev-server.mjs';
import { listFeatures, loadFeature } from './journeys.mjs';

const run = (cmd, args, cwd) => {
  try {
    return execFileSync(cmd, args, { cwd, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};

/** Process listening on the origin's port, and the directory it runs in. */
function listener(origin) {
  const port = new URL(origin).port || '80';
  const pid = run('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t']).split('\n')[0];
  if (!pid) return null;
  const cwd = run('lsof', ['-a', '-p', pid, '-d', 'cwd', '-Fn'])
    .split('\n')
    .find((line) => line.startsWith('n'))
    ?.slice(1);
  return { pid, cwd };
}

/** Returns [{ status: 'ok' | 'warn' | 'fail', label, detail }]. */
export async function doctor({ root, origin }) {
  const checks = [];
  const add = (status, label, detail) => checks.push({ status, label, detail });

  const browserPath = chromium.executablePath();
  if (fs.existsSync(browserPath)) add('ok', 'Playwright Chromium', browserPath);
  else add('fail', 'Playwright Chromium', 'missing: run npx playwright install chromium');

  const redisVersion = run('redis-server', ['--version']);
  if (redisVersion) add('ok', 'redis-server', `${redisVersion.split(' ')[2]} (journeys that write use a scratch copy)`);
  else add('warn', 'redis-server', 'not on PATH: journeys that write data cannot run (brew install redis)');

  const branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], root);
  const head = run('git', ['rev-parse', '--short', 'HEAD'], root);
  const dirty = run('git', ['status', '--porcelain'], root).split('\n').filter(Boolean).length;
  add('ok', 'Checkout', `${root} on ${branch} @ ${head}${dirty ? `, ${dirty} uncommitted file(s)` : ''}`);

  if (!(await answering(origin))) {
    add('ok', origin, 'nothing answering: verify will start its own dev server');
  } else {
    const owner = listener(origin);
    if (!owner) add('warn', origin, 'answering, but the listening process could not be identified');
    else if (owner.cwd === root)
      add('ok', origin, `this checkout's dev server (pid ${owner.pid}): --reuse-server is safe for page checks`);
    else
      add(
        'fail',
        origin,
        `pid ${owner.pid} serves ${owner.cwd ?? 'an unknown directory'}, not this checkout: stop it or pass another --local`,
      );
  }

  for (const name of listFeatures(root)) {
    const feature = await loadFeature(root, name);
    add('ok', `Journeys: ${name}`, `${feature.selected.join(', ')}${feature.redis ? ' (scratch Redis)' : ''}`);
    for (const upstream of feature.upstreams ?? []) {
      const response = await fetch(upstream.url, { signal: AbortSignal.timeout(10_000) }).catch((error) => error);
      if (response instanceof Error) add('warn', upstream.label, `unreachable: ${response.message}`);
      else if (!response.ok) add('warn', upstream.label, `HTTP ${response.status}`);
      else add('ok', upstream.label, `HTTP ${response.status}`);
    }
  }
  return checks;
}
