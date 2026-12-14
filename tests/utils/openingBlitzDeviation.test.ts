import { describe, expect, it } from 'vitest';
import {
  DEVIATION_MIN_PROB,
  OFF_BOOK_MAX_LOSS,
  gradeOffBook,
  pickDeviation,
  topMove,
} from '~/features/openingBlitz/lib/deviation';
import { winDrop } from '~/utils/chess/winChance';

describe('pickDeviation', () => {
  const predictions = [
    { uci: 'e7e5', prob: 0.5 },
    { uci: 'c7c5', prob: 0.3 },
    { uci: 'e7e6', prob: 0.1 },
    { uci: 'g7g6', prob: 0.05 },
  ];

  it('picks the likeliest move outside the repertoire', () => {
    expect(pickDeviation(predictions, ['e7e5'])).toEqual({ uci: 'c7c5', prob: 0.3 });
    expect(pickDeviation(predictions, ['e7e5', 'c7c5'])).toEqual({ uci: 'e7e6', prob: 0.1 });
  });

  it('never picks a repertoire move, nor one under the probability floor', () => {
    expect(DEVIATION_MIN_PROB).toBe(0.08);
    expect(pickDeviation(predictions, ['e7e5', 'c7c5', 'e7e6'])).toBeNull();
    expect(pickDeviation(predictions, ['e7e5'], 0.4)).toBeNull();
    expect(pickDeviation([], [])).toBeNull();
  });

  it('does not rely on the predictions being sorted', () => {
    expect(pickDeviation([...predictions].reverse(), ['e7e5'])).toEqual({ uci: 'c7c5', prob: 0.3 });
  });
});

describe('gradeOffBook', () => {
  it('accepts a reply within 5 points of win chance of the best', () => {
    const scores = new Map([
      ['g1f3', 40],
      ['b1c3', 25],
      ['h2h4', -150],
    ]);
    expect(winDrop(40, 25)).toBeLessThanOrEqual(OFF_BOOK_MAX_LOSS);
    expect(gradeOffBook(scores, 'b1c3')).toMatchObject({ verdict: 'good', best: 'g1f3' });
    expect(gradeOffBook(scores, 'g1f3')).toMatchObject({ verdict: 'good', best: 'g1f3', loss: 0 });
  });

  it('flags a reply that gives up more than 5 points as a blunder', () => {
    const scores = new Map([
      ['g1f3', 40],
      ['h2h4', -150],
    ]);
    const grade = gradeOffBook(scores, 'h2h4')!;
    expect(grade.verdict).toBe('blunder');
    expect(grade.best).toBe('g1f3');
    expect(grade.loss).toBeCloseTo(winDrop(40, -150));
  });

  it('puts the threshold exactly at 5 points', () => {
    // Find a pair of evals either side of the line.
    const near = (cp: number) =>
      new Map([
        ['a', 0],
        ['b', -cp],
      ]);
    let cp = 0;
    while (winDrop(0, -(cp + 1)) <= OFF_BOOK_MAX_LOSS) cp++;
    expect(gradeOffBook(near(cp), 'b')?.verdict).toBe('good');
    expect(gradeOffBook(near(cp + 1), 'b')?.verdict).toBe('blunder');
  });

  it('returns null when the reply wasn’t scored', () => {
    expect(gradeOffBook(new Map([['a', 0]]), 'b')).toBeNull();
  });
});

describe('topMove', () => {
  it('is the highest-scoring move', () => {
    expect(
      topMove(
        new Map([
          ['a', -20],
          ['b', 30],
          ['c', 10],
        ]),
      ),
    ).toBe('b');
    expect(topMove(new Map())).toBeNull();
  });
});
