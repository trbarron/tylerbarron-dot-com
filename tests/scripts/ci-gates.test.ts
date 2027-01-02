import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { describe, it, expect } from 'vitest';
import { parse } from 'yaml';
import { decide, FORMAL, FORMAL_CHECK, JOURNEYS_CHECK, unreachable } from '../../scripts/ci-gates.mjs';

const BEFORE = 'b'.repeat(40);
const SHA = 'c'.repeat(40);
const HEAD = 'd'.repeat(40);

/** A merged, up-to-date PR whose journeys passed, unless a field is overridden. */
function fakeIo(over: Record<string, unknown> = {}) {
  return {
    changedFiles: async () => ['app/routes/book-club.tsx'],
    mergedPr: async () => ({ number: 7, headSha: HEAD }),
    sameTree: async () => true,
    contains: async () => true,
    conclusion: async () => 'success',
    ...over,
  };
}

const push = { eventName: 'push', before: BEFORE, sha: SHA };

describe('unreachable paths', () => {
  it.each([
    'posts/2027-goals.mdx',
    'public/images/posts/2027-goals/chart.png',
    'public/images/og/2027-goals.png',
    'public/images/models/trophy.glb',
    'docs/deployment.md',
    'README.md',
    '.claude/skills/verify-page/features/book-club.md',
    'tests/unit/foo.test.ts',
    'scripts/generate-og-image.py',
    'commitlint.config.js',
    'paseo.json',
  ])('skips %s', (file) => expect(unreachable(file)).toBe(true));

  it.each([
    'app/components/chessboard.tsx',
    'app/root.tsx',
    'server/index.ts',
    'public/images/chesser-guesser/logo.png',
    'public/images/global/avatar.png',
    'public/fonts/inter-latin-wght-normal.woff2',
    'package.json',
    'package-lock.json',
    'vite.config.ts',
    'scripts/journeys/book-club.mjs',
    'scripts/lib/vite-posts.mjs',
    'scripts/verify-page.mjs',
    'scripts/ci-gates.mjs',
    '.github/workflows/deploy.yml',
    'app/notes.md',
  ])('runs for %s', (file) => expect(unreachable(file)).toBe(false));
});

describe('pull requests', () => {
  it('skips when every change is unreachable', async () => {
    const io = fakeIo({ changedFiles: async () => ['posts/a.mdx', 'public/images/og/a.png'] });
    expect((await decide({ eventName: 'pull_request' }, io)).run).toBe(false);
  });

  it('runs when one change is reachable, without looking for a merged PR', async () => {
    const io = fakeIo({
      changedFiles: async () => ['posts/a.mdx', 'app/root.tsx'],
      mergedPr: async () => {
        throw new Error('not consulted for PRs');
      },
    });
    const decision = await decide({ eventName: 'pull_request' }, io);
    expect(decision.run).toBe(true);
    expect(decision.reason).toContain('app/root.tsx');
  });
});

describe('pushes to main', () => {
  it('skips a posts-only push', async () => {
    const io = fakeIo({ changedFiles: async () => ['posts/2027-goals.mdx'], mergedPr: async () => null });
    expect((await decide(push, io)).run).toBe(false);
  });

  it('skips a merge of an up-to-date PR whose journeys passed on the same tree', async () => {
    const decision = await decide(push, fakeIo());
    expect(decision.run).toBe(false);
    expect(decision.reason).toContain('#7');
  });

  it.each([
    ['a direct push of app code', { mergedPr: async () => null }],
    ['a merge whose tree differs from the PR head', { sameTree: async () => false }],
    ['a PR that was behind main', { contains: async () => false }],
    ['a PR whose journeys failed', { conclusion: async () => 'failure' }],
    ['a PR whose journeys were skipped', { conclusion: async () => 'skipped' }],
    ['a PR with no journeys result', { conclusion: async () => null }],
    ['a force push', { changedFiles: async () => null }],
  ])('runs for %s', async (_, over) => {
    expect((await decide(push, fakeIo(over))).run).toBe(true);
  });

  it('runs for a new branch and for manual runs', async () => {
    expect((await decide({ ...push, before: '0'.repeat(40) }, fakeIo())).run).toBe(true);
    expect((await decide({ eventName: 'workflow_dispatch', sha: SHA }, fakeIo())).run).toBe(true);
  });
});

describe('journey selection', () => {
  it.each([
    ['app/components/goals-sheet.tsx', ''],
    ['.github/workflows/weekly.yml', ''],
    ['.github/workflows/pr-title.yml', ''],
    ['app/routes/api/multiple-choice-chess/create.ts', 'multiple-choice-chess'],
    ['app/features/collaborative-checkmate/server/game.server.ts', 'collaborative-checkmate'],
    ['app/features/multiple-choice-chess/hooks/use-multiple-choice-chess-game.ts', 'multiple-choice-chess'],
    ['app/utils/multiplayer/open-games.server.ts', 'collaborative-checkmate multiple-choice-chess'],
    ['app/components/open-games.tsx', 'collaborative-checkmate multiple-choice-chess'],
    ['app/hooks/use-open-games.ts', 'collaborative-checkmate multiple-choice-chess'],
    ['app/routes/api/pokemon-cup/submit.ts', ''],
    ['app/routes/api/vampire-survivors/scores.ts', 'vampire-survivors'],
    ['app/routes/vampire-survivors-rl.tsx', 'vampire-survivors'],
    ['app/components/chart-markers.tsx', 'runescape-rascals vampire-survivors'],
    ['app/features/camel-up-cup/lib/strength.ts', 'camel-up-cup'],
    ['public/images/pizza-rating/pizza-places.json', 'pizza-rating'],
    ['app/routes/book-club.$pollId.tsx', 'book-club'],
    ['app/features/opening-blitz/components/drill-arena.tsx', 'beyond-the-book opening-blitz'],
    ['app/features/opening-blitz/lib/repertoires/black-starter.pgn', 'beyond-the-book opening-blitz'],
    ['app/features/opening-blitz/hooks/use-blitz-run-log.ts', 'beyond-the-book opening-blitz'],
    ['app/routes/api/blunder-watch/game.ts', 'blunder-watch'],
    ['app/features/marginal-maia-mentor/lib/progress.ts', 'marginal-maia-mentor'],
    ['scripts/journeys/chesser-guesser.mjs', 'blunder-watch chesser-guesser'],
    ['app/components/username-dialog.tsx', 'blunder-watch chesser-guesser'],
    ['app/components/leaderboard.tsx', 'beyond-the-book blunder-watch chesser-guesser opening-blitz'],
    [
      'app/hooks/use-username.ts',
      'beyond-the-book blunder-watch chesser-guesser collaborative-checkmate opening-blitz',
    ],
    [
      'app/features/marginal-maia-mentor/components/run-progress.tsx',
      'beyond-the-book marginal-maia-mentor opening-blitz',
    ],
    ['tests/integration/opening-blitz-practice.test.ts', 'beyond-the-book opening-blitz'],
    ['scripts/test-practice-log.sh', 'beyond-the-book opening-blitz'],
    ['app/features/opening-blitz/lib/storage.ts', 'beyond-the-book opening-blitz'],
    ['app/features/beyond-the-book/components/game-review.tsx', 'beyond-the-book'],
    [
      'app/components/chessboard.tsx',
      'beyond-the-book blunder-watch chesser-guesser collaborative-checkmate marginal-maia-mentor multiple-choice-chess opening-blitz',
    ],
    [
      'app/utils/chess/stockfish-pool.ts',
      'beyond-the-book blunder-watch chesser-guesser collaborative-checkmate marginal-maia-mentor multiple-choice-chess opening-blitz',
    ],
    ['app/features/book-club/lib/types.ts', 'book-club'],
    ['app/utils/private-paths.ts', 'all'],
    ['app/components/button.tsx', 'all'],
    ['app/routes/book-club-new.tsx', 'all'],
    ['scripts/journeys/new-feature.mjs', 'all'],
    ['package-lock.json', 'all'],
    ['vite.config.ts', 'all'],
    ['.github/actions/journeys/action.yml', 'all'],
  ])('selects for %s', async (file, features) => {
    const io = fakeIo({ changedFiles: async () => [file] });
    expect(await decide({ eventName: 'pull_request' }, io)).toMatchObject({ run: Boolean(features), features });
  });

  it('unions features once and lets unknown changes override them', async () => {
    const files = [
      'posts/a.mdx',
      'app/routes/opening-blitz.tsx',
      'app/features/opening-blitz/hooks/use-opening-blitz.ts',
      'app/routes/book-club.tsx',
    ];
    const io = fakeIo({ changedFiles: async () => files, mergedPr: async () => null });
    expect((await decide(push, io)).features).toBe('beyond-the-book book-club opening-blitz');
    files.push('app/root.tsx');
    expect((await decide(push, io)).features).toBe('all');
  });

  it('always runs everything on a schedule or manual dispatch', async () => {
    for (const eventName of ['schedule', 'workflow_dispatch']) {
      expect(await decide({ eventName }, fakeIo())).toMatchObject({ run: true, features: 'all' });
    }
  });
});

describe('waiting for the same PR tree', () => {
  it.each(['success', 'failure', 'cancelled', 'skipped', null])(
    'handles a pending check followed by %s',
    async (result) => {
      let waits = 0;
      const decision = await decide(
        push,
        fakeIo({
          conclusion: async () => (waits ? result : 'unfinished'),
          wait: async () => {
            waits++;
          },
        }),
      );
      expect(waits).toBe(1);
      expect(decision).toMatchObject({ run: result !== 'success', features: result === 'success' ? '' : 'book-club' });
    },
  );

  it('runs the selected checks after a bounded wait', async () => {
    let elapsed = 0;
    const decision = await decide(
      push,
      fakeIo({
        conclusion: async () => 'unfinished',
        wait: async (ms: number) => {
          elapsed += ms;
        },
      }),
    );
    expect(elapsed).toBe(90_000);
    expect(decision).toMatchObject({ run: true, features: 'book-club' });
  });
});

describe('formal checks', () => {
  const formal = (files: string[], over = {}) =>
    decide({ eventName: 'pull_request' }, fakeIo({ changedFiles: async () => files, ...over }), FORMAL);

  it.each([
    'posts/2027-goals.mdx',
    'public/images/og/a.png',
    'docs/deployment.md',
    'AGENT.md',
    'app/components/button.tsx',
    'app/features/opening-blitz/components/drill-arena.tsx',
    'app/routes/book-club.tsx',
    'scripts/journeys/book-club.mjs',
    'scripts/generate-og-image.py',
    '.github/workflows/nightly.yml',
  ])('skips %s', async (file) => expect((await formal([file])).run).toBe(false));

  it.each([
    'app/features/collaborative-checkmate/lib/rules.ts',
    'app/routes/api/multiple-choice-chess/move.ts',
    'app/features/opening-blitz/lib/run.ts',
    'tests/integration/collaborative-checkmate-game.test.ts',
    'package-lock.json',
    'scripts/mutation-check.mjs',
    '.github/workflows/deploy.yml',
    'something/new.ts',
  ])('runs for %s', async (file) => expect((await formal(['posts/a.mdx', file])).run).toBe(true));

  it('reuses the PR’s formal check, not its journeys', async () => {
    const conclusion = async (_sha: string, check: string) => (check === FORMAL_CHECK ? 'success' : 'failure');
    const io = fakeIo({ changedFiles: async () => ['app/utils/a.ts'], conclusion });
    expect((await decide(push, io, FORMAL)).run).toBe(false);
    expect((await decide(push, io)).run).toBe(true);
  });
});

describe('deploy.yml', () => {
  const workflow = parse(readFileSync('.github/workflows/deploy.yml', 'utf8'));

  it('names the checks the gate looks up', () => {
    const names = Object.values<{ name: string }>(workflow.jobs).map((job) => job.name);
    expect(names).toEqual(expect.arrayContaining([JOURNEYS_CHECK, FORMAL_CHECK]));
  });

  it('deploys only after every other job', () => {
    const others = Object.keys(workflow.jobs).filter((job) => job !== 'deploy');
    expect([...workflow.jobs.deploy.needs].sort()).toEqual(others.sort());
  });
});

// Guard against a component moving into another feature's import graph. The
// gate itself runs before npm ci, so check its ownership rules here with esbuild.
// A journey that opens other features' pages (`visits`) depends on those too.
it.each(globSync('scripts/journeys/*.mjs'))('covers the runtime imports of %s', async (journey) => {
  const feature = journey
    .split('/')
    .at(-1)!
    .replace(/\.mjs$/, '');
  const { visits = [] } = (await import(pathToFileURL(path.resolve(journey)).href)).default;
  const opened = [feature, ...visits.map((route: string) => route.slice(1))];
  const pages = opened.flatMap((name) => {
    const files = globSync(`app/routes/${name}.*`);
    expect(files, `no route file for ${name}`).not.toEqual([]);
    return files;
  });
  const { metafile } = await build({
    entryPoints: ['app/root.tsx', ...pages, ...opened.flatMap((name) => globSync(`app/routes/api/${name}/**/*.ts`))],
    bundle: true,
    packages: 'external',
    // Match Vite's ?raw imports and keep repertoire files in the dependency graph.
    loader: { '.pgn': 'text' },
    external: ['*.css', '*.css?url', '*.png', 'virtual:*'],
    format: 'esm',
    outdir: 'out',
    write: false,
    metafile: true,
  });
  for (const file of [...Object.keys(metafile.inputs), ...opened.map((name) => `scripts/journeys/${name}.mjs`)]) {
    const { features } = await decide({ eventName: 'pull_request' }, fakeIo({ changedFiles: async () => [file] }));
    expect(features === 'all' || features.split(' ').includes(feature), `${file} must run ${feature}`).toBe(true);
  }
});
