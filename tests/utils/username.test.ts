import { describe, expect, it } from 'vitest';
import { USERNAME_RE, pickUsername } from '~/utils/username';

describe('USERNAME_RE', () => {
  it('takes 1–20 letters, numbers or underscores', () => {
    expect(['a', 'Tyler_B', '7', 'x'.repeat(20)].every((name) => USERNAME_RE.test(name))).toBe(true);
    expect(['', 'x'.repeat(21), 'two words', 'a.b', 'a-b', 'émile'].some((name) => USERNAME_RE.test(name))).toBe(false);
  });
});

describe('pickUsername', () => {
  it('keeps the name a game already had, so nobody is renamed', () => {
    expect(pickUsername('old_guesser', 'shared', ['old_guesser', 'old_watcher'])).toBe('old_guesser');
  });

  it('uses the shared name, then another game’s', () => {
    expect(pickUsername(null, 'shared', [null, 'old_watcher'])).toBe('shared');
    expect(pickUsername(null, null, [null, 'old_watcher'])).toBe('old_watcher');
  });

  it('skips names the games would refuse', () => {
    expect(pickUsername('two words', '', ['ok'])).toBe('ok');
    expect(pickUsername(null, null, [])).toBe('');
  });
});
