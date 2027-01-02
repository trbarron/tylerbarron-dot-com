import { afterEach, expect, it, vi } from 'vitest';
import { sendGuess } from '~/features/chesser-guesser/lib/send-guess';

const GUESS = { username: 'magnus', date: '2024-01-15', puzzleIndex: 1, guess: 100 };
const answer = (status: number, body: object) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(body, { status })),
  );

afterEach(() => vi.unstubAllGlobals());

it('returns the guess it sent and the day’s total', async () => {
  answer(200, { score: 20, totalScore: 70, puzzlesCompleted: 2 });
  expect(await sendGuess(GUESS)).toEqual({ guess: 100, totalScore: 70 });
});

it('returns the guess already saved, so a retry after a lost answer can go on', async () => {
  answer(409, { error: 'You already submitted this puzzle', saved: { guess: 90, totalScore: 60 } });
  expect(await sendGuess(GUESS)).toEqual({ guess: 90, totalScore: 60 });
});

it.each([
  ['a duplicate with no saved guess', 409, { error: 'You already submitted this puzzle' }],
  ['any other refusal', 500, { error: 'Failed to submit puzzle score', saved: { guess: 90, totalScore: 60 } }],
])('throws for %s', async (_, status, body) => {
  answer(status, body);
  await expect(sendGuess(GUESS)).rejects.toThrow(body.error);
});

it('throws when the answer is lost', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
  await expect(sendGuess(GUESS)).rejects.toThrow('Couldn’t reach the server');
});
