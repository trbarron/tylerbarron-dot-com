import { Chess } from 'chess.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isThreefold, positionsAfter } from '~/features/multiple-choice-chess/lib/repetition';

/** Few pieces and no pawn moves to speak of, so random games repeat positions often. */
const START = '4k3/8/8/8/8/8/8/R3K3 w Q - 0 1';

describe('repetition', () => {
  it('agrees with chess.js playing the whole game, move by move', async () => {
    let repetitions = 0;
    await fc.assert(
      fc.property(fc.array(fc.nat(2), { minLength: 20, maxLength: 60 }), (picks) => {
        const whole = new Chess(START);
        let positions: string[] = [];
        for (const pick of picks) {
          const moves = whole.moves();
          if (!moves.length) break;
          const from = whole.fen();
          whole.move(moves[pick % moves.length]);
          positions = positionsAfter(positions, from, whole.fen());
          expect(isThreefold(positions)).toBe(whole.isThreefoldRepetition());
          if (isThreefold(positions)) repetitions++;
        }
      }),
    );
    expect(repetitions).toBeGreaterThan(0);
  });

  it('starts again after a capture or a pawn move', () => {
    expect(positionsAfter(['a', 'b'], 'x w - - 3 9', 'y b - - 0 9')).toEqual(['y b - -']);
  });
});
