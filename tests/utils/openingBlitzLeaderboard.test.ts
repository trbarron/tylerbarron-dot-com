import { describe, expect, it } from 'vitest';
import { RunPost, Username } from '~/contracts/openingBlitz';
import { validToken } from '~/features/openingBlitz/server/leaderboard.server';
import { maxScore, multiplier } from '~/features/openingBlitz/lib/scoring';

describe('maxScore', () => {
  it('is every answer an Out of book call (2) at the multiplier its streak reached', () => {
    const slow = (n: number) => Array.from({ length: n }, (_, i) => 2 * multiplier(i)).reduce((a, b) => a + b, 0);
    for (const n of [0, 1, 5, 6, 19, 20, 21, 300]) expect(maxScore(n)).toBe(slow(n));
    expect(maxScore(5)).toBe(10);
    expect(maxScore(10)).toBe(30);
  });
});

describe('RunPost', () => {
  it('accepts a possible run', () => {
    expect(RunPost.parse({ score: 7, correct: 6, attempts: 8, token: 'x' })).toEqual({
      score: 7,
      correct: 6,
      attempts: 8,
    });
    expect(RunPost.parse({ score: 0, correct: 0, attempts: 1 })).toEqual({ score: 0, correct: 0, attempts: 1 });
  });

  it.each([
    ['not an object', null],
    ['bad run id', { score: 1, correct: 1, attempts: 1, runId: 'bad' }],
    ['no answers', { score: 0, correct: 0, attempts: 0 }],
    ['more right than asked', { score: 3, correct: 3, attempts: 2 }],
    ['more points than the multiplier allows', { score: 11, correct: 5, attempts: 5 }],
    ['a fraction', { score: 1.5, correct: 2, attempts: 2 }],
    ['a negative', { score: -1, correct: 2, attempts: 2 }],
    ['a string', { score: '4', correct: 2, attempts: 2 }],
    ['too many answers', { score: 0, correct: 0, attempts: 5001 }],
  ])('rejects %s', (_, body) => {
    expect(RunPost.safeParse(body).success).toBe(false);
  });
});

describe('usernames and tokens', () => {
  const validUsername = (name: unknown) => Username.safeParse(name).success;

  it('takes 2–20 letters, numbers or underscores', () => {
    expect(['ab', 'Tyler_B', 'x'.repeat(20)].every(validUsername)).toBe(true);
    expect(['a', 'x'.repeat(21), 'two words', 'émile', '', undefined, 42].some(validUsername)).toBe(false);
  });

  it('only takes tokens shaped like the server makes them', () => {
    expect(validToken('A'.repeat(32))).toBe(true);
    expect(validToken('A'.repeat(31))).toBe(false);
    expect(validToken('A'.repeat(31) + '/')).toBe(false);
  });
});
