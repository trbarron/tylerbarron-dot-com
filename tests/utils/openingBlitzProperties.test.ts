/**
 * Property tests for Opening Blitz's spaced-repetition review scheduler,
 * position-weighting/branch-indexing scheduler, and per-position stats.
 *
 * tests/mutations/openingBlitzReviews.mjs injects plausible bugs into these
 * modules and requires this suite to catch every one.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildRepertoire, parsePgn } from '~/features/openingBlitz/lib/pgnTree';
import { dueKeys, enroll, localDay, schedule, signature, type ReviewCard } from '~/features/openingBlitz/lib/reviews';
import {
  MAIA_FLOOR,
  buildIndex,
  maiaFactor,
  openingBranches,
  pathTo,
  pickWeighted,
  positionWeight,
  type ScheduleState,
} from '~/features/openingBlitz/lib/scheduler';
import { RECENT_ANSWERS, recentOf, updateStat } from '~/features/openingBlitz/lib/stats';
import {
  CLOCK_SECONDS,
  type AnswerLog,
  type InputMode,
  type PositionStat,
  type PositionStats,
} from '~/features/openingBlitz/lib/types';

// ── reviews.ts ──────────────────────────────────────────────────────────────

const INTERVALS = [1, 3, 7, 14, 30] as const;

function makeAnswer(overrides: Partial<AnswerLog> = {}): AnswerLog {
  return {
    kind: 'book',
    key: 'pos-1',
    moves: ['e4'],
    book: ['e5', 'c5'],
    played: 'e5',
    outcome: 'right',
    ms: 1200,
    at: Date.UTC(2026, 5, 1, 12, 0, 0),
    points: 100,
    streak: 1,
    ...overrides,
  };
}

describe('Opening Blitz reviews.ts properties', () => {
  it('signature() is invariant under permutation of book moves', () => {
    const moveArb = fc.constantFrom('e4', 'd4', 'c4', 'Nf3', 'Nc3', 'Bb5', 'O-O', 'exd5');
    fc.assert(
      fc.property(
        fc.array(moveArb, { minLength: 1, maxLength: 6 }),
        fc.integer({ min: 0, max: 100 }),
        (moves, seed) => {
          const shuffled = [...moves];
          let s = seed;
          for (let i = shuffled.length - 1; i > 0; i--) {
            s = (s * 1664525 + 1013904223) >>> 0;
            const j = s % (i + 1);
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
          }
          expect(signature(shuffled)).toBe(signature(moves));
        },
      ),
    );
  });

  it('schedule() state machine obeys early-hit no-op, miss reset, interval caps, recall emission, and book-change reset', () => {
    const stepArb = fc.record({
      dayDelta: fc.integer({ min: 0, max: 40 }),
      outcome: fc.constantFrom<AnswerLog['outcome']>('right', 'wrong', 'time'),
      input: fc.constantFrom<InputMode>('board', 'type'),
      changeBook: fc.oneof({ weight: 8, arbitrary: fc.constant(false) }, { weight: 1, arbitrary: fc.constant(true) }),
    });

    const baseMs = Date.UTC(2026, 0, 1, 12, 0, 0);

    fc.assert(
      fc.property(fc.array(stepArb, { minLength: 1, maxLength: 25 }), (steps) => {
        let card: ReviewCard | undefined = undefined;
        let currentDayOffset = 0;
        let bookVersion = 0;

        for (const st of steps) {
          currentDayOffset += st.dayDelta;
          if (st.changeBook) bookVersion++;
          const book = bookVersion % 2 === 0 ? ['e5', 'c5'] : ['d5'];
          const at = baseMs + currentDayOffset * 86_400_000;
          const today = localDay(at);
          const ans = makeAnswer({ book, outcome: st.outcome, at });
          const prev = card;
          const res = schedule(prev, 'rep-1', ans, st.input);
          const next = res.card;

          const sameBook = prev !== undefined && prev.moves === signature(book);
          const missed = st.outcome !== 'right';

          if (sameBook && !missed && prev.due > today) {
            // Early hit does nothing.
            expect(next).toBe(prev);
            expect(res.recall).toBeUndefined();
          } else {
            expect(next.lastDay).toBe(today);
            expect(next.missed).toBe(missed);
            expect(next.moves).toBe(signature(book));

            if (!sameBook || missed) {
              expect(next.level).toBe(0);
              expect(next.due).toBe(today + INTERVALS[0]);
            } else {
              const expectedLevel = Math.min(prev.level + 1, INTERVALS.length - 1);
              expect(next.level).toBe(expectedLevel);
              expect(next.due).toBe(today + INTERVALS[expectedLevel]);
            }

            if (sameBook && prev.level >= 0 && prev.due <= today) {
              expect(res.recall).toEqual({ days: today - prev.lastDay, input: st.input });
            } else {
              expect(res.recall).toBeUndefined();
            }
          }
          card = next;
        }
      }),
    );
  });

  it('dueKeys() returns only due cards, ordered by due ascending, then missed first, then positionWeight descending', () => {
    const cardArb = fc.integer({ min: 1, max: 30 }).chain((n) =>
      fc.record({
        repertoireId: fc.constant('rep'),
        key: fc.constant(`k-${n}`),
        moves: fc.constant('e4'),
        level: fc.integer({ min: -1, max: 4 }),
        lastDay: fc.integer({ min: 100, max: 120 }),
        due: fc.integer({ min: 100, max: 130 }),
        missed: fc.boolean(),
      }),
    );

    fc.assert(
      fc.property(
        fc.uniqueArray(cardArb, { minLength: 1, maxLength: 20, selector: (c) => c.key }),
        fc.integer({ min: 100, max: 130 }),
        fc.dictionary(
          fc.integer({ min: 1, max: 30 }).map((n) => `k-${n}`),
          fc
            .record({
              seen: fc.integer({ min: 1, max: 10 }),
              missed: fc.integer({ min: 0, max: 10 }),
              avgMs: fc.integer({ min: 100, max: 15_000 }),
            })
            .map((s) => ({ ...s, missed: Math.min(s.missed, s.seen) })),
        ),
        (cards, today, stats) => {
          const byKey = new Map<string, ReviewCard>(cards.map((c) => [c.key, c]));
          const keys = dueKeys(cards, today, stats);
          const expectedDue = cards.filter((c) => c.due <= today);
          expect(keys.length).toBe(expectedDue.length);

          const state: ScheduleState = { stats, seenThisRun: new Set(), clockMs: CLOCK_SECONDS * 1000 };
          for (let i = 0; i < keys.length; i++) {
            const c = byKey.get(keys[i])!;
            expect(c.due).toBeLessThanOrEqual(today);
            if (i > 0) {
              const prev = byKey.get(keys[i - 1])!;
              expect(prev.due).toBeLessThanOrEqual(c.due);
              if (prev.due === c.due) {
                expect(Number(prev.missed)).toBeGreaterThanOrEqual(Number(c.missed));
                if (prev.missed === c.missed) {
                  expect(positionWeight(prev.key, state)).toBeGreaterThanOrEqual(positionWeight(c.key, state));
                }
              }
            }
          }
        },
      ),
    );
  });

  it('enroll() creates a card due immediately at level -1 with matching signature', () => {
    const rep = buildRepertoire(parsePgn('1. e4 e5 2. Nf3 Nc6 *'), { side: 'white', name: 't', source: 'pgn' });
    const card = enroll(rep, rep.rootKey, 500);
    expect(card.level).toBe(-1);
    expect(card.due).toBe(500);
    expect(card.missed).toBe(false);
    expect(card.moves).toBe('e4');
  });
});

// ── scheduler.ts ────────────────────────────────────────────────────────────

describe('Opening Blitz scheduler.ts properties', () => {
  it('positionWeight() returns 3 for unseen positions, stays in [1, 10], and increases with miss rate and slowness', () => {
    const unseenState: ScheduleState = { stats: {}, seenThisRun: new Set(), clockMs: 10_000 };
    expect(positionWeight('unseen', unseenState)).toBe(3);

    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 50 }),
        fc.integer({ min: 0, max: 50 }),
        fc.integer({ min: 0, max: 50 }),
        fc.integer({ min: 0, max: 20_000 }),
        fc.integer({ min: 0, max: 20_000 }),
        fc.integer({ min: 1000, max: 15_000 }),
        (seen, m1, m2, t1, t2, clockMs) => {
          const lowMiss = Math.min(m1, m2, seen);
          const highMiss = Math.min(Math.max(m1, m2), seen);
          const fast = Math.min(t1, t2);
          const slow = Math.max(t1, t2);

          const stats: PositionStats = {
            a: { seen, missed: lowMiss, avgMs: fast },
            b: { seen, missed: highMiss, avgMs: fast },
            c: { seen, missed: lowMiss, avgMs: slow },
          };
          const s: ScheduleState = { stats, seenThisRun: new Set(), clockMs };
          const wa = positionWeight('a', s);
          const wb = positionWeight('b', s);
          const wc = positionWeight('c', s);

          for (const w of [wa, wb, wc]) {
            expect(w).toBeGreaterThanOrEqual(1);
            expect(w).toBeLessThanOrEqual(10);
          }
          expect(wb).toBeGreaterThanOrEqual(wa);
          expect(wc).toBeGreaterThanOrEqual(wa);
        },
      ),
    );
  });

  it('pickWeighted() always returns an item from the list and never picks zero-weight items when positive weights exist', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0, max: 100, noNaN: true }), { minLength: 1, maxLength: 12 }),
        fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
        (weights, r) => {
          const items = weights.map((_, i) => i);
          const picked = pickWeighted(items, weights, () => r);
          expect(items).toContain(picked);
          if (weights.some((w) => w > 0)) {
            expect(weights[picked]).toBeGreaterThan(0);
          }
        },
      ),
    );
  });

  it('maiaFactor() is floored at MAIA_FLOOR and passes through larger probabilities', () => {
    expect(maiaFactor(undefined)).toBe(MAIA_FLOOR);
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (p) => {
        const f = maiaFactor(p);
        expect(f).toBeGreaterThanOrEqual(MAIA_FLOOR);
        if (p >= MAIA_FLOOR) expect(f).toBe(p);
      }),
    );
  });

  it('buildIndex() and pathTo() reach valid paths for every allowed position in a multi-branch repertoire', () => {
    const pgn = [
      '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *',
      '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 *',
      '1. e4 c5 2. Nf3 d6 3. d4 cxd4 *',
      '1. e4 e6 2. d4 d5 3. Nc3 Nf6 *',
    ].join('\n\n');
    const rep = buildRepertoire(parsePgn(pgn), { side: 'white', name: 'multi', source: 'pgn' });
    const branches = openingBranches(rep);
    expect(branches.length).toBeGreaterThan(1);

    fc.assert(
      fc.property(fc.subarray(branches.map((b) => b.id)), (chosen) => {
        const index = buildIndex(rep, chosen.length ? chosen : null);
        for (const d of index.decisions) {
          expect(index.allowed.has(d)).toBe(true);
          expect(rep.nodes[d].turn).toBe(rep.side);
          expect(rep.nodes[d].edges.length).toBeGreaterThan(0);
        }
        for (const key of index.allowed) {
          const steps = pathTo(index, key);
          let cur = rep.rootKey;
          for (const st of steps) {
            expect(st.fromKey).toBe(cur);
            const edge = rep.nodes[cur].edges.find((e) => e.uci === st.uci);
            expect(edge?.nextKey).toBe(st.key);
            cur = st.key;
          }
          expect(cur).toBe(key);
        }
      }),
    );
  });
});

// ── stats.ts ────────────────────────────────────────────────────────────────

describe('Opening Blitz stats.ts properties', () => {
  it('updateStat() and recentOf() track exact lifetime totals and a sliding RECENT_ANSWERS window', () => {
    const answerArb = fc.option(fc.integer({ min: 50, max: 15_000 }), { nil: null });
    fc.assert(
      fc.property(fc.array(answerArb, { minLength: 1, maxLength: 20 }), (answers) => {
        let stat: PositionStat | undefined;
        for (const ms of answers) stat = updateStat(stat, ms);

        const hits = answers.filter((x): x is number => x !== null);
        expect(stat!.seen).toBe(answers.length);
        expect(stat!.missed).toBe(answers.length - hits.length);
        const expectedLifetimeAvg = hits.length ? hits.reduce((a, b) => a + b, 0) / hits.length : 0;
        expect(Math.abs(stat!.avgMs - expectedLifetimeAvg)).toBeLessThan(1e-6);

        const window = answers.slice(-RECENT_ANSWERS);
        const windowHits = window.filter((x): x is number => x !== null);
        const rec = recentOf(stat!);
        expect(rec.seen).toBe(window.length);
        expect(rec.missed).toBe(window.length - windowHits.length);
        const expectedRecentAvg = windowHits.length ? windowHits.reduce((a, b) => a + b, 0) / windowHits.length : 0;
        expect(Math.abs(rec.avgMs - expectedRecentAvg)).toBeLessThan(1e-6);
      }),
    );
  });
});
