/** Covered by tests/mutations/maia.mjs (`npm run test:mutations`). */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  MAIA_MOVE_VOCAB,
  MAIA_TOKENS_PER_POSITION,
  decodePolicy,
  mirrorSquare,
  mirrorUci,
  sample,
  vocabIndex,
  vocabMove,
  writeTokens,
} from '~/utils/chess/maia/maia-encoding';
import {
  MAX_TRIES,
  advanceQueue,
  afterTry,
  answeredRight,
  extraGuesses,
  gradeByScores,
  gradeKnown,
  initialQueue,
  type Guess,
  type Verdict,
} from '~/features/marginal-maia-mentor/lib/drill';
import type { DrillCard } from '~/features/marginal-maia-mentor/lib/types';

const FILES = 'abcdefgh'.split('');
const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;
const PROMOS = ['q', 'r', 'b', 'n'] as const;
const PIECES = 'PNBRQKpnbrqk'.split('');

const squareArb = fc.tuple(fc.constantFrom(...FILES), fc.constantFrom(...RANKS)).map(([f, r]) => `${f}${r}`);
const normalUciArb = fc.tuple(squareArb, squareArb).map(([a, b]) => `${a}${b}`);
const promoUciArb = fc
  .tuple(fc.constantFrom(...FILES), fc.constantFrom(...FILES), fc.constantFrom(...PROMOS))
  .map(([f1, f2, p]) => `${f1}7${f2}8${p}`);
const modelUciArb = fc.oneof(normalUciArb, promoUciArb);

/** Build a valid FEN piece placement from a 64-element board array (null = empty). */
function boardToPlacement(cells: (string | null)[]): string {
  const ranks: string[] = [];
  for (let r = 0; r < 8; r++) {
    let row = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const piece = cells[r * 8 + f];
      if (!piece) {
        empty++;
      } else {
        if (empty) {
          row += String(empty);
          empty = 0;
        }
        row += piece;
      }
    }
    if (empty) row += String(empty);
    ranks.push(row);
  }
  return ranks.join('/');
}

const swapCase = (c: string) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase());

const boardArb = fc.array(
  fc.oneof({ weight: 5, arbitrary: fc.constant(null) }, { weight: 1, arbitrary: fc.constantFrom(...PIECES) }),
  {
    minLength: 64,
    maxLength: 64,
  },
);

describe('Maia-3 encoding properties', () => {
  it('mirrorSquare and mirrorUci are involutions that preserve file and promotion piece', async () => {
    await fc.assert(
      fc.property(squareArb, (sq) => {
        const m = mirrorSquare(sq);
        expect(m[0]).toBe(sq[0]);
        expect(Number(m[1]) + Number(sq[1])).toBe(9);
        expect(mirrorSquare(m)).toBe(sq);
      }),
    );

    await fc.assert(
      fc.property(modelUciArb, (uci) => {
        const m = mirrorUci(uci);
        expect(m.slice(4)).toBe(uci.slice(4));
        expect(mirrorUci(m)).toBe(uci);
      }),
    );
  });

  it('vocabIndex and vocabMove form a bijection over all 4,352 policy indices', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: MAIA_MOVE_VOCAB - 1 }), (idx) => {
        const uci = vocabMove(idx);
        expect(vocabIndex(uci)).toBe(idx);
      }),
      { numRuns: 400 },
    );

    await fc.assert(
      fc.property(modelUciArb, (uci) => {
        const idx = vocabIndex(uci);
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(MAIA_MOVE_VOCAB);
        expect(vocabMove(idx)).toBe(uci);
      }),
      { numRuns: 300 },
    );
  });

  it('writeTokens writes exact one-hot piece counts and is invariant under color-flipping white↔black FENs', async () => {
    await fc.assert(
      fc.property(boardArb, fc.integer({ min: 0, max: 3 }), (cells, slot) => {
        const whitePlacement = boardToPlacement(cells);
        const blackPlacement = whitePlacement
          .split('/')
          .reverse()
          .map((row) => row.split('').map(swapCase).join(''))
          .join('/');
        const whiteFen = `${whitePlacement} w - - 0 1`;
        const blackFen = `${blackPlacement} b - - 0 1`;

        const stride = MAIA_TOKENS_PER_POSITION;
        const outW = new Float32Array(stride * 4);
        const outB = new Float32Array(stride * 4);
        const offset = slot * stride;

        writeTokens(whiteFen, outW, offset);
        writeTokens(blackFen, outB, offset);

        // Identical tokens after mirroring black back to mover's frame, and zero outside the slot
        let same = true;
        let outsideZero = true;
        for (let i = 0; i < outW.length; i++) {
          if (outB[i] !== outW[i]) same = false;
          if ((i < offset || i >= offset + stride) && outW[i] !== 0) outsideZero = false;
        }
        expect(same).toBe(true);
        expect(outsideZero).toBe(true);

        // Exact piece count and at most one channel per square
        const pieceCount = cells.filter(Boolean).length;
        let ones = 0;
        let validOneHot = true;
        for (let sq = 0; sq < 64; sq++) {
          let active = 0;
          for (let ch = 0; ch < 12; ch++) {
            const v = outW[offset + sq * 12 + ch];
            if (v !== 0 && v !== 1) validOneHot = false;
            active += v;
          }
          if (active > 1) validOneHot = false;
          ones += active;
        }
        expect(validOneHot).toBe(true);
        expect(ones).toBe(pieceCount);
      }),
    );
  });

  it('decodePolicy produces a sorted, shift-invariant probability distribution with white↔black symmetry', async () => {
    const uniqueMovesArb = fc.uniqueArray(normalUciArb, { minLength: 1, maxLength: 15 });

    await fc.assert(
      fc.property(
        uniqueMovesArb,
        fc.array(fc.double({ min: -50, max: 50, noNaN: true }), { minLength: 15, maxLength: 15 }),
        fc.double({ min: -500, max: 500, noNaN: true }),
        (moves, weights, shift) => {
          const logits = new Float32Array(MAIA_MOVE_VOCAB);
          const shifted = new Float32Array(MAIA_MOVE_VOCAB);
          moves.forEach((uci, i) => {
            const idx = vocabIndex(uci);
            logits[idx] = weights[i % weights.length];
            shifted[idx] = weights[i % weights.length] + shift;
          });

          const whiteFen = '8/8/8/8/8/8/8/8 w - - 0 1';
          const blackFen = '8/8/8/8/8/8/8/8 b - - 0 1';
          const res = decodePolicy(logits, 0, whiteFen, moves);
          const resShifted = decodePolicy(shifted, 0, whiteFen, moves);
          const resBlack = decodePolicy(logits, 0, blackFen, moves.map(mirrorUci));

          expect(res.length).toBe(moves.length);
          const total = res.reduce((s, m) => s + m.prob, 0);
          expect(Math.abs(total - 1)).toBeLessThan(1e-5);

          for (let i = 0; i < res.length; i++) {
            expect(res[i].prob).toBeGreaterThanOrEqual(0);
            expect(res[i].prob).toBeLessThanOrEqual(1);
            if (i > 0) expect(res[i - 1].prob).toBeGreaterThanOrEqual(res[i].prob);
            // Shift invariance
            expect(Math.abs(res[i].prob - resShifted[i].prob)).toBeLessThan(1e-5);
            // Color-flip symmetry
            expect(resBlack[i].uci).toBe(mirrorUci(res[i].uci));
            expect(Math.abs(resBlack[i].prob - res[i].prob)).toBeLessThan(1e-5);
          }
        },
      ),
    );
  });
});

// ── Marginal Maia Mentor flashcard rules ─────────────────────────────────────────────

const SAMPLE_CARD: DrillCard = {
  id: 'g1-10',
  fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  ply: 10,
  color: 'w',
  played: { uci: 'e2e4', san: 'e4' },
  target: { uci: 'd2d4', san: 'd4', prob: 0.5 },
  evalPlayed: 0,
  evalTarget: 150,
  userElo: 1500,
  targetElo: 1700,
  oppElo: 1500,
  opponent: 'bob',
  speed: 'blitz',
};

describe('Marginal Maia Mentor drill.ts properties', () => {
  it('initialQueue is a permutation of all indices with every due card before every completed card', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 30 }),
        fc.array(fc.boolean(), { minLength: 30, maxLength: 30 }),
        fc.integer({ min: 1, max: 1000 }),
        (n, doneFlags, seed) => {
          const cards = Array.from({ length: n }, (_, i) => ({ ...SAMPLE_CARD, id: `c-${i}` }));
          const completed = new Set(cards.filter((_, i) => doneFlags[i]).map((c) => c.id));
          let s = seed;
          const rng = () => {
            s = (s * 1664525 + 1013904223) >>> 0;
            return s / 0x100000000;
          };

          const queue = initialQueue(cards, completed, rng);
          expect(queue.length).toBe(n);
          expect([...queue].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));

          let sawCompleted = false;
          for (const idx of queue) {
            const isDone = completed.has(cards[idx].id);
            if (isDone) sawCompleted = true;
            else expect(sawCompleted).toBe(false);
          }
        },
      ),
    );
  });

  it('advanceQueue pops one element at a time and calls refill only when the queue becomes empty', async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 20 }), { minLength: 1, maxLength: 15 }),
        fc.array(fc.integer({ min: 0, max: 20 }), { minLength: 1, maxLength: 5 }),
        (queue, fresh) => {
          let refilled = 0;
          const next = advanceQueue(queue, () => {
            refilled++;
            return fresh;
          });
          if (queue.length > 1) {
            expect(refilled).toBe(0);
            expect(next).toEqual(queue.slice(1));
          } else {
            expect(refilled).toBe(1);
            expect(next).toEqual(fresh);
          }
        },
      ),
    );
  });

  it('afterTry enforces MAX_TRIES=2, records guesses in order, and sets firstTry accurately', async () => {
    const verdictArb = fc.constantFrom<Verdict>('correct', 'also-good', 'wrong');
    const guessArb = fc.integer({ min: 1, max: 99 }).map((n): Guess => ({ uci: `a1b${(n % 8) + 1}`, san: `M${n}` }));

    await fc.assert(
      fc.property(fc.array(fc.tuple(verdictArb, guessArb), { minLength: MAX_TRIES, maxLength: MAX_TRIES }), (steps) => {
        let misses: Guess[] = [];
        for (let i = 0; i < steps.length; i++) {
          const [verdict, guess] = steps[i];
          const outcome = afterTry(misses, verdict, guess);
          if (verdict === 'wrong' && i + 1 < MAX_TRIES) {
            expect(outcome.kind).toBe('retry');
            if (outcome.kind === 'retry') {
              expect(outcome.misses).toEqual([...misses, guess]);
              misses = outcome.misses;
            }
          } else {
            expect(outcome.kind).toBe('done');
            if (outcome.kind === 'done') {
              expect(outcome.answer.verdict).toBe(verdict);
              expect(outcome.answer.firstTry).toBe(i === 0);
              expect(outcome.answer.guesses).toEqual([...misses, guess]);
              expect(answeredRight(outcome.answer)).toBe(verdict === 'correct' || verdict === 'also-good');
            }
            break;
          }
        }
      }),
    );
  });

  it('gradeKnown and gradeByScores are consistent and monotonic in the guessed move eval', async () => {
    expect(gradeKnown(SAMPLE_CARD, SAMPLE_CARD.target)?.verdict).toBe('correct');
    expect(gradeKnown(SAMPLE_CARD, SAMPLE_CARD.played)?.verdict).toBe('wrong');
    expect(gradeByScores({ uci: 'g1f3', san: 'Nf3' }, null).verdict).toBe('wrong');

    await fc.assert(
      fc.property(
        fc.integer({ min: -1000, max: 1000 }),
        fc.integer({ min: -1000, max: 1000 }),
        fc.integer({ min: -1000, max: 1000 }),
        fc.integer({ min: 0, max: 20 }),
        (target, a, b, margin) => {
          const worse = Math.min(a, b);
          const better = Math.max(a, b);
          const rWorse = gradeByScores({ uci: 'g1f3', san: 'Nf3' }, { target, guess: worse }, margin);
          const rBetter = gradeByScores({ uci: 'b1c3', san: 'Nc3' }, { target, guess: better }, margin);
          if (rWorse.verdict === 'also-good') expect(rBetter.verdict).toBe('also-good');
          // Matching the target eval is always also-good for any non-negative margin.
          expect(gradeByScores({ uci: 'c2c4', san: 'c4' }, { target, guess: target }, margin).verdict).toBe(
            'also-good',
          );
        },
      ),
    );
  });

  it('extraGuesses excludes target/played moves and deduplicates repeated tries', async () => {
    const movePool = [
      SAMPLE_CARD.target,
      SAMPLE_CARD.played,
      { uci: 'g1f3', san: 'Nf3' },
      { uci: 'c2c4', san: 'c4' },
      { uci: 'b1c3', san: 'Nc3' },
    ];
    await fc.assert(
      fc.property(fc.array(fc.constantFrom(...movePool), { maxLength: 10 }), (guesses) => {
        const extra = extraGuesses(SAMPLE_CARD, { verdict: 'wrong', guesses, firstTry: false });
        const ucis = extra.map((g) => g.uci);
        expect(ucis).not.toContain(SAMPLE_CARD.target.uci);
        expect(ucis).not.toContain(SAMPLE_CARD.played.uci);
        expect(new Set(ucis).size).toBe(ucis.length);
      }),
    );
  });
});

describe('sample', () => {
  it('samples Maia’s moves by probability, deterministically for a fixed source', () => {
    const preds = [
      { uci: 'a', prob: 0.5 },
      { uci: 'b', prob: 0.3 },
      { uci: 'c', prob: 0.2 },
    ];
    expect(sample(preds, () => 0)).toBe('a');
    expect(sample(preds, () => 0.6)).toBe('b');
    expect(sample(preds, () => 0.99)).toBe('c');
    expect(sample([], () => 0.5)).toBeNull();
  });

  it('sample() always selects an existing move (or null iff empty) and never picks zero-probability moves when positive ones exist', async () => {
    expect(sample([], () => 0.5)).toBeNull();

    await fc.assert(
      fc.property(
        fc.array(
          fc.oneof(
            { weight: 1, arbitrary: fc.constant(0) },
            { weight: 2, arbitrary: fc.double({ min: 0, max: 1, noNaN: true }) },
          ),
          { minLength: 1, maxLength: 12 },
        ),
        fc.oneof(
          { weight: 1, arbitrary: fc.constant(0) },
          { weight: 3, arbitrary: fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }) },
        ),
        (probs, r) => {
          const predictions = probs.map((prob, i) => ({ uci: `m${i}`, prob }));
          const chosen = sample(predictions, () => r);
          expect(chosen).not.toBeNull();
          const entry = predictions.find((p) => p.uci === chosen);
          expect(entry).toBeDefined();
          if (probs.some((p) => p > 0)) {
            expect(entry!.prob).toBeGreaterThan(0);
          }
        },
      ),
    );
  });
});
