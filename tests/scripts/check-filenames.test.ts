import { describe, expect, it } from 'vitest';
import { suggestName } from '../../scripts/check-filenames.mjs';

describe('check-filenames', () => {
  it.each([
    'app/components/board.tsx',
    'app/utils/rate-limit.server.ts',
    'app/features/critical-d4/components/critical-d4.tsx',
    'app/routes/_index.tsx',
    'app/routes/$.tsx',
    'app/routes/collaborative-checkmate.$gameId.$playerId.tsx',
    'app/routes/robots[.]txt.ts',
    'posts/2027-goals.mdx',
    '.claude/skills/verify-page/SKILL.md',
    '.git-blame-ignore-revs',
    'README.md',
  ])('accepts %s', (file) => expect(suggestName(file)).toBeNull());

  it.each([
    ['app/features/BlunderWatch/components/GameBoard.tsx', 'app/features/blunder-watch/components/game-board.tsx'],
    ['app/hooks/usePolling.ts', 'app/hooks/use-polling.ts'],
    ['posts/stardewLLMDialog.mdx', 'posts/stardew-llm-dialog.mdx'],
    ['public/images/posts/a/bb_01_contact.png', 'public/images/posts/a/bb-01-contact.png'],
    ['public/images/SSBM/fox.jpg', 'public/images/ssbm/fox.jpg'],
    ['public/images/my photo.jpg', 'public/images/my-photo.jpg'],
    ['app/routes/bookClub.$pollId.tsx', 'app/routes/book-club.$pollId.tsx'],
  ])('renames %s', (file, name) => expect(suggestName(file)).toBe(name));

  it('allows route syntax only in app/routes/', () => {
    expect(suggestName('app/utils/$gameId.ts')).toBe('app/utils/game-id.ts');
  });
});
