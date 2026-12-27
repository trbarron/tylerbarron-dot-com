/**
 * Properties of the shared chess helpers that every chess tool relies on,
 * checked over generated inputs rather than a handful of examples.
 */

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { formatEval, formatPawns } from '~/utils/chess/evaluation';
import { parseScore, scoreValue, type EngineScore } from '~/utils/chess/stockfish';
import { winDrop, winPercent } from '~/utils/chess/winChance';

const cp = fc.integer({ min: -5000, max: 5000 });

describe('winPercent', () => {
  it('stays within 0–100', () => {
    fc.assert(fc.property(fc.integer(), (x) => winPercent(x) >= 0 && winPercent(x) <= 100));
  });

  it('never decreases as the eval improves', () => {
    fc.assert(fc.property(cp, cp, (a, b) => (a <= b ? winPercent(a) <= winPercent(b) : true)));
  });

  it('is symmetric around an even position', () => {
    fc.assert(fc.property(cp, (x) => Math.abs(winPercent(x) + winPercent(-x) - 100) < 1e-9));
  });

  it('treats every eval past ±1000 cp the same', () => {
    fc.assert(fc.property(fc.integer({ min: 1000, max: 1e7 }), (x) => winPercent(x) === winPercent(1000)));
  });

  it('measures a drop as non-negative when the first move is at least as good', () => {
    fc.assert(fc.property(cp, cp, (a, b) => (a >= b ? winDrop(a, b) >= 0 : winDrop(a, b) <= 0)));
  });
});

describe('formatEval / formatPawns', () => {
  // Draw half the inputs near zero so negative values that round to zero (-49..-1 at 0 decimals,
  // -4..-1 at 1 decimal) are hit reliably rather than on <1% of uniform [-999, 999] draws.
  const nearZeroOrAny = fc.oneof(fc.integer({ min: -50, max: 50 }), fc.integer({ min: -999, max: 999 }));

  it('never shows negative zero, and signs nonzero values', () => {
    fc.assert(
      fc.property(nearZeroOrAny, fc.integer({ min: 0, max: 3 }), (x, decimals) => {
        const text = formatPawns(x, { decimals });
        expect(text).not.toMatch(/^-0(\.0*)?$/);
        expect(text).toMatch(/^([+-]\d+(\.\d+)?|0(\.0+)?)$/);
      }),
      {
        examples: [
          [-1, 1],
          [-49, 0],
        ],
      },
    );
  });

  it('rounds to within half a step of the true value', () => {
    fc.assert(
      fc.property(fc.integer({ min: -999, max: 999 }), fc.integer({ min: 0, max: 3 }), (x, decimals) => {
        expect(Math.abs(Number(formatPawns(x, { decimals })) - x / 100)).toBeLessThanOrEqual(
          0.5 * 10 ** -decimals + 1e-9,
        );
      }),
    );
  });

  it('names the winner at ±10 pawns and beyond', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1000, max: 1e6 }), (x) => {
        expect(formatEval(x)).toBe('White is winning');
        expect(formatEval(-x)).toBe('Black is winning');
      }),
    );
  });
});

describe('parseScore / scoreValue', () => {
  const score: fc.Arbitrary<EngineScore> = fc.oneof(
    fc.record({ type: fc.constant('cp' as const), value: fc.integer({ min: -30_000, max: 30_000 }) }),
    fc.record({
      type: fc.constant('mate' as const),
      value: fc.integer({ min: -200, max: 200 }).filter((n) => n !== 0),
    }),
  );

  it('reads back the score from a UCI info line', () => {
    fc.assert(
      fc.property(score, fc.nat(40), (s, depth) => {
        const line = `info depth ${depth} seldepth ${depth + 2} multipv 1 score ${s.type} ${s.value} nodes 1234 pv e2e4`;
        expect(parseScore(line)).toEqual(s);
      }),
    );
  });

  it('ranks any mate for the mover above any centipawn eval, and any mate against below', () => {
    fc.assert(
      fc.property(score, score, (a, b) => {
        const rank = (s: EngineScore) => (s.type === 'mate' ? (s.value > 0 ? 2 : 0) : 1);
        if (rank(a) !== rank(b)) expect(scoreValue(a) > scoreValue(b)).toBe(rank(a) > rank(b));
      }),
    );
  });

  // Every pair here tests both orders. Drawn from `score`, only 1 pair in 32 did.
  it('ranks a sooner mate higher for the mover, and lower against', () => {
    const mate = (value: number) => scoreValue({ type: 'mate', value });
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 200 }), fc.integer({ min: 1, max: 200 }), (moves, more) => {
        expect(mate(moves)).toBeGreaterThan(mate(moves + more));
        expect(mate(-moves)).toBeLessThan(mate(-moves - more));
      }),
    );
  });
});
