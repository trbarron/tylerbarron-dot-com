import { describe, it, expect } from 'vitest';
import { decide, unreachable } from '../../scripts/journeys-needed.mjs';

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
    journeysConclusion: async () => 'success',
    ...over,
  };
}

const push = { eventName: 'push', before: BEFORE, sha: SHA };

describe('unreachable paths', () => {
  it.each([
    'posts/2027Goals.mdx',
    'public/images/posts/2027Goals/chart.png',
    'public/images/og/2027Goals.png',
    'public/images/pizza/pizza-places.json',
    'docs/deployment.md',
    'README.md',
    '.claude/skills/verify-page/features/book-club.md',
    'tests/utils/foo.test.ts',
    'scripts/generate-og-image.py',
    'commitlint.config.js',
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
    'scripts/journeys-needed.mjs',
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
    ['a PR whose journeys failed', { journeysConclusion: async () => 'failure' }],
    ['a PR whose journeys were skipped', { journeysConclusion: async () => 'skipped' }],
    ['a PR with no journeys result', { journeysConclusion: async () => null }],
    ['a force push', { changedFiles: async () => null }],
  ])('runs for %s', async (_, over) => {
    expect((await decide(push, fakeIo(over))).run).toBe(true);
  });

  it('runs for a new branch and for manual runs', async () => {
    expect((await decide({ ...push, before: '0'.repeat(40) }, fakeIo())).run).toBe(true);
    expect((await decide({ eventName: 'workflow_dispatch', sha: SHA }, fakeIo())).run).toBe(true);
  });
});
