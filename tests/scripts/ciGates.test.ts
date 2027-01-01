import { globSync, readFileSync } from 'node:fs';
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
    changedFiles: async () => ['app/routes/bookClub.tsx'],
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
    'posts/2027Goals.mdx',
    'public/images/posts/2027Goals/chart.png',
    'public/images/og/2027Goals.png',
    'public/images/models/trophy.glb',
    'docs/deployment.md',
    'README.md',
    '.claude/skills/verify-page/features/book-club.md',
    'tests/utils/foo.test.ts',
    'scripts/generate-og-image.py',
    'commitlint.config.js',
    'paseo.json',
  ])('skips %s', (file) => expect(unreachable(file)).toBe(true));

  it.each([
    'app/components/Chessboard.tsx',
    'app/root.tsx',
    'server/index.ts',
    'public/images/ChesserGuesser/logo.png',
    'public/images/Global/avatar.png',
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
    const io = fakeIo({ changedFiles: async () => ['posts/2027Goals.mdx'], mergedPr: async () => null });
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
    ['app/components/GoalsSheet.tsx', ''],
    ['.github/workflows/weekly.yml', ''],
    ['app/routes/api/multipleChoiceChess/create.ts', 'multiple-choice-chess'],
    ['app/utils/collaborativeCheckmate/game.server.ts', 'collaborative-checkmate'],
    ['app/hooks/useMultipleChoiceChessGame.ts', 'multiple-choice-chess'],
    ['app/utils/multiplayer/openGames.server.ts', 'collaborative-checkmate multiple-choice-chess'],
    ['app/components/OpenGames.tsx', 'collaborative-checkmate multiple-choice-chess'],
    ['app/hooks/useOpenGames.ts', 'collaborative-checkmate multiple-choice-chess'],
    ['app/routes/api/pokemonCup/submit.ts', ''],
    ['app/routes/api/vampireSurvivors/scores.ts', 'vampire-survivors'],
    ['app/routes/vampireSurvivorsRl.tsx', 'vampire-survivors'],
    ['app/components/ChartMarkers.tsx', 'runescape-rascals vampire-survivors'],
    ['app/utils/camelUpCup/strength.ts', 'camel-up-cup'],
    ['public/images/pizza/pizza-places.json', 'pizza-rating'],
    ['app/routes/bookClub.$pollId.tsx', 'book-club'],
    ['app/features/openingBlitz/components/DrillArena.tsx', 'opening-blitz'],
    ['app/features/openingBlitz/lib/repertoires/Black-Starter.pgn', 'opening-blitz'],
    ['app/features/openingBlitz/hooks/useBlitzRunLog.ts', 'opening-blitz'],
    ['app/routes/api/blunderWatch/game.ts', 'blunder-watch'],
    ['app/utils/maiaDrills/progress.ts', 'maia-drills'],
    ['scripts/journeys/chesser-guesser.mjs', 'chesser-guesser'],
    ['app/components/UsernameDialog.tsx', 'blunder-watch chesser-guesser'],
    ['app/components/Leaderboard.tsx', 'blunder-watch chesser-guesser opening-blitz'],
    ['app/hooks/useUsername.ts', 'beyond-the-book blunder-watch chesser-guesser collaborative-checkmate opening-blitz'],
    ['app/components/MaiaDrills/RunProgress.tsx', 'maia-drills opening-blitz'],
    ['tests/integration/openingBlitzPractice.test.ts', 'beyond-the-book opening-blitz'],
    ['scripts/test-practice-log.sh', 'beyond-the-book opening-blitz'],
    ['app/features/openingBlitz/lib/storage.ts', 'beyond-the-book opening-blitz'],
    ['app/components/BeyondTheBook/GameReview.tsx', 'beyond-the-book'],
    [
      'app/components/Chessboard.tsx',
      'beyond-the-book blunder-watch chesser-guesser collaborative-checkmate maia-drills multiple-choice-chess opening-blitz',
    ],
    [
      'app/utils/chess/stockfishPool.ts',
      'beyond-the-book blunder-watch chesser-guesser collaborative-checkmate maia-drills multiple-choice-chess opening-blitz',
    ],
    ['app/utils/bookClub/types.ts', 'all'],
    ['app/components/Button.tsx', 'all'],
    ['app/routes/bookClubNew.tsx', 'all'],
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
      'app/routes/openingBlitz.tsx',
      'app/features/openingBlitz/hooks/useOpeningBlitz.ts',
      'app/routes/bookClub.tsx',
    ];
    const io = fakeIo({ changedFiles: async () => files, mergedPr: async () => null });
    expect((await decide(push, io)).features).toBe('book-club opening-blitz');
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
    'posts/2027Goals.mdx',
    'public/images/og/a.png',
    'docs/deployment.md',
    'AGENT.md',
    'app/components/Button.tsx',
    'app/features/openingBlitz/components/DrillArena.tsx',
    'app/routes/bookClub.tsx',
    'scripts/journeys/book-club.mjs',
    'scripts/generate-og-image.py',
    '.github/workflows/nightly.yml',
  ])('skips %s', async (file) => expect((await formal([file])).run).toBe(false));

  it.each([
    'app/utils/collaborativeCheckmate/rules.ts',
    'app/routes/api/multipleChoiceChess/move.ts',
    'app/features/openingBlitz/lib/run.ts',
    'tests/integration/collaborativeCheckmateGame.test.ts',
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
it.each(globSync('scripts/journeys/*.mjs'))('covers the runtime imports of %s', async (journey) => {
  const feature = journey
    .split('/')
    .at(-1)!
    .replace(/\.mjs$/, '');
  const key = feature.replace(/-(\w)/g, (_, c) => c.toUpperCase());
  const pages = globSync(`app/routes/${key}.*`);
  expect(pages.length).toBeGreaterThan(0);
  const { metafile } = await build({
    entryPoints: ['app/root.tsx', ...pages, ...globSync(`app/routes/api/${key}/**/*.ts`)],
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
  for (const file of Object.keys(metafile.inputs)) {
    const { features } = await decide({ eventName: 'pull_request' }, fakeIo({ changedFiles: async () => [file] }));
    expect(features === 'all' || features.split(' ').includes(feature), `${file} must run ${feature}`).toBe(true);
  }
});
