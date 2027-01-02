import { describe, expect, it } from 'vitest';
import { addRound, isCorrectSide, type Round } from '~/features/chesser-guesser/lib/rounds';
import type { GameMode } from '~/features/chesser-guesser/lib/types';

describe('isCorrectSide', () => {
  it.each([
    { actual: 150, guess: 1, correct: true },
    { actual: 150, guess: 400, correct: true },
    { actual: 150, guess: 0, correct: false },
    { actual: 150, guess: -1, correct: false },
    { actual: -150, guess: -1, correct: true },
    { actual: -150, guess: 0, correct: false },
    { actual: -150, guess: 1, correct: false },
    { actual: 0, guess: 19, correct: true },
    { actual: 19, guess: -19, correct: true },
    { actual: 0, guess: 20, correct: false },
    { actual: -19, guess: -20, correct: false },
    { actual: 20, guess: 5, correct: true },
    { actual: -20, guess: -5, correct: true },
  ])('eval $actual, guess $guess: $correct', ({ actual, guess, correct }) => {
    expect(isCorrectSide(guess, actual)).toBe(correct);
  });
});

describe('addRound', () => {
  const play = (rounds: Round[], mode: GameMode, count: number) => {
    for (let i = 1; i <= count; i++) rounds = addRound(rounds, { fen: `${mode} ${i}`, eval: 0, guess: 0, mode });
    return rounds;
  };
  const fens = (rounds: Round[], mode: GameMode) => rounds.filter((r) => r.mode === mode).map((r) => r.fen);

  it('puts the newest round first', () => {
    expect(fens(play([], 'endless', 3), 'endless')).toEqual(['endless 3', 'endless 2', 'endless 1']);
  });

  it('keeps 15 endless and 4 ranked rounds, whichever is played last', () => {
    const endlessLast = play(play([], 'daily', 6), 'endless', 20);
    const rankedLast = play(play([], 'endless', 20), 'daily', 6);
    for (const rounds of [endlessLast, rankedLast]) {
      expect(fens(rounds, 'daily')).toEqual(['daily 6', 'daily 5', 'daily 4', 'daily 3']);
      expect(fens(rounds, 'endless')).toHaveLength(15);
      expect(fens(rounds, 'endless')[0]).toBe('endless 20');
    }
  });
});
