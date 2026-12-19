/**
 * Property tests for the API contract layer and the pure data-boundary rules
 * behind it (validation, storage round-trips, deck merging, scoring, ballot
 * normalization).
 *
 * tests/mutations/contracts.mjs injects plausible bugs into the covered modules
 * and requires this suite to catch every one.
 */

import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { features } from '~/contracts';
import { Deck as DeckSchema, SPEEDS, type Deck, type DeckAddition, type DrillCard } from '~/contracts/maiaDrills';
import { MpResult, NOTE_IDS, SCALE_IDS, type ScaleId } from '~/contracts/mediaProfile';
import { calculateScore } from '~/utils/blunderWatch/scoring';
import { normalizeBallot } from '~/utils/bookClub/types';
import { winDrop } from '~/utils/chess/winChance';
import { parse, parseQuery, queryOf, readStored } from '~/utils/contract.server';
import { mergeIntoDeck, validateDeck } from '~/utils/maiaDrills/decks.server';
import { LIMITS } from '~/utils/maiaDrills/types';
import { validateResult } from '~/utils/mediaProfile/share.server';

// ── Shared contract helpers ─────────────────────────────────────────────────

describe('contract.server helpers', () => {
  const inputSchemas = features.flatMap((f) =>
    f.endpoints.flatMap((e) => [
      ...(e.query ? [{ label: `${e.method} ${e.path} query`, schema: e.query }] : []),
      ...(e.body && e.bodyType !== 'multipart/form-data'
        ? [{ label: `${e.method} ${e.path} body`, schema: e.body }]
        : []),
    ]),
  );

  it('parse() never throws on arbitrary JSON across every endpoint schema and returns a non-empty error on failure', () => {
    expect(inputSchemas.length).toBeGreaterThan(20);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: inputSchemas.length - 1 }), fc.jsonValue(), (idx, payload) => {
        const { schema } = inputSchemas[idx];
        const result = parse(schema, payload);
        if (!result.ok) {
          expect(typeof result.error).toBe('string');
          expect(result.error.length).toBeGreaterThan(0);
        }
      }),
      { numRuns: 300 },
    );
  });

  it('queryOf() drops empty parameters and keeps the first value for duplicate keys', () => {
    const keyArb = fc.constantFrom('a', 'b', 'c', 'd');
    const valArb = fc.oneof(fc.constant(''), fc.stringMatching(/^[a-zA-Z0-9_-]{1,12}$/));

    fc.assert(
      fc.property(fc.array(fc.tuple(keyArb, valArb), { maxLength: 15 }), (pairs) => {
        const params = new URLSearchParams();
        for (const [k, v] of pairs) params.append(k, v);
        const req = new Request(`https://example.com/api/test?${params.toString()}`);
        const got = queryOf(req);

        const expected: Record<string, string> = {};
        for (const [k, v] of pairs) {
          if (v !== '' && !(k in expected)) expected[k] = v;
        }
        expect(got).toEqual(expected);
      }),
    );
  });

  it('parseQuery() validates parsed query objects against schemas without throwing', () => {
    const schema = z.object({ n: z.string().regex(/^\d+$/).transform(Number).optional() });
    fc.assert(
      fc.property(fc.string({ maxLength: 30 }), (raw) => {
        const params = new URLSearchParams();
        params.set('n', raw);
        const req = new Request(`https://example.com/api/test?${params.toString()}`);
        const res = parseQuery(schema, req);
        if (raw === '') {
          expect(res).toEqual({ ok: true, data: { n: undefined } });
        } else if (/^\d+$/.test(raw)) {
          expect(res).toEqual({ ok: true, data: { n: Number(raw) } });
        } else {
          expect(res.ok).toBe(false);
        }
      }),
    );
  });

  it('readStored() never throws on arbitrary text and round-trips valid JSON values', () => {
    const schema = z.object({ a: z.number().int(), b: z.string() });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      fc.assert(
        fc.property(fc.string({ maxLength: 80 }), (raw) => {
          const parsed = readStored(schema, raw, 'test');
          if (parsed !== null) {
            expect(Number.isInteger(parsed.a)).toBe(true);
            expect(typeof parsed.b).toBe('string');
          }
        }),
      );
      fc.assert(
        fc.property(fc.integer({ min: -1e9, max: 1e9 }), fc.string({ maxLength: 40 }), (a, b) => {
          expect(readStored(schema, JSON.stringify({ a, b }), 'test')).toEqual({ a, b });
        }),
      );
    } finally {
      spy.mockRestore();
    }
  });
});

// ── Media Profile validation ────────────────────────────────────────────────

describe('Media Profile validateResult properties', () => {
  const scaleArb = fc.constantFrom<ScaleId>(...SCALE_IDS);
  const validScoreArb = fc.integer({ min: 0, max: 10 }).map((n) => n * 10);

  const validScoresArb = fc
    .dictionary(scaleArb, validScoreArb, { minKeys: 1, maxKeys: 6 })
    .filter((obj) => Object.keys(obj).length >= 1);

  const noteIdArb = fc.constantFrom(...NOTE_IDS);
  const subScaleArb = fc.constantFrom(...SCALE_IDS.filter((id) => id.includes('.')));

  const validNotesArb = fc.dictionary(
    noteIdArb,
    fc.oneof(fc.constant('   '), fc.string({ minLength: 1, maxLength: 60 })),
    { maxKeys: 5 },
  );

  it('accepts every well-formed submission, normalizes whitespace, drops blank notes, and round-trips through MpResult', () => {
    fc.assert(
      fc.property(
        validScoresArb,
        validNotesArb,
        fc.option(fc.string({ maxLength: 40 }), { nil: undefined }),
        fc.option(fc.boolean(), { nil: undefined }),
        fc.option(fc.boolean(), { nil: undefined }),
        (scores, notes, name, broadcaster, isPublic) => {
          const res = validateResult({ scores, notes, name, broadcaster, isPublic });
          expect(res.ok).toBe(true);
          if (!res.ok) return;

          // Every stored note is non-empty and trimmed.
          for (const [k, v] of Object.entries(res.value.notes)) {
            expect(SCALE_IDS).toContain(k);
            expect(v.length).toBeGreaterThan(0);
            expect(v).toBe(v.trim());
          }
          // Name is collapsed and trimmed, or omitted if blank.
          if (res.value.name !== undefined) {
            expect(res.value.name.length).toBeGreaterThan(0);
            expect(res.value.name).not.toMatch(/\s{2,}|^\s|\s$/);
          }
          // Round-trips cleanly through the storage contract.
          expect(readStored(MpResult, JSON.stringify(res.value), 'mp')).toEqual(res.value);
        },
      ),
    );
  });

  it('rejects any score outside {0, 10, ..., 100} or any unknown scale id', () => {
    const badScore = fc.oneof(
      fc.integer({ min: -500, max: -1 }),
      fc.integer({ min: 101, max: 500 }),
      fc.integer({ min: 1, max: 99 }).filter((n) => n % 10 !== 0),
    );
    fc.assert(
      fc.property(scaleArb, badScore, (scale, score) => {
        expect(validateResult({ scores: { [scale]: score } }).ok).toBe(false);
      }),
    );
    fc.assert(
      fc.property(
        fc.stringMatching(/^[a-z]{3,12}$/).filter((k) => !(SCALE_IDS as readonly string[]).includes(k)),
        validScoreArb,
        (unknownScale, score) => {
          expect(validateResult({ scores: { [unknownScale]: score } }).ok).toBe(false);
        },
      ),
    );
    fc.assert(
      fc.property(subScaleArb, scaleArb, validScoreArb, (subScale, scale, score) => {
        expect(validateResult({ scores: { [scale]: score }, notes: { [subScale]: 'note' } }).ok).toBe(false);
      }),
    );
  });
});

// ── Maia Drills validation & merging ────────────────────────────────────────

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const drillCardArb = (idArb: fc.Arbitrary<string>): fc.Arbitrary<DrillCard> =>
  fc.record({
    id: idArb,
    fen: fc.constant(START_FEN),
    ply: fc.integer({ min: 0, max: 200 }),
    color: fc.constantFrom<'w' | 'b'>('w', 'b'),
    played: fc.constant({ uci: 'e2e4', san: 'e4' }),
    target: fc.record({
      uci: fc.constant('d2d4'),
      san: fc.constant('d4'),
      prob: fc.double({ min: 0, max: 1, noNaN: true }),
    }),
    evalPlayed: fc.integer({ min: -1000, max: 1000 }),
    evalTarget: fc.integer({ min: -1000, max: 1000 }),
    userElo: fc.integer({ min: 600, max: 2600 }),
    targetElo: fc.integer({ min: 600, max: 2600 }),
    oppElo: fc.integer({ min: 600, max: 2600 }),
    opponent: fc.stringMatching(/^[A-Za-z0-9_]{1,20}$/),
    speed: fc.constantFrom(...SPEEDS),
  });

const uniqueCardsArb = (min: number, max: number) =>
  fc
    .uniqueArray(fc.integer({ min: 1, max: 5000 }), { minLength: min, maxLength: max })
    .chain((nums) => fc.tuple(...nums.map((n) => drillCardArb(fc.constant(`g${n}-${n % 90}`)))));

describe('Maia Drills validateDeck & mergeIntoDeck properties', () => {
  it('validates well-formed decks, normalizes username, strips extras, and round-trips through Deck schema', () => {
    const usernameArb = fc.stringMatching(/^[A-Za-z0-9_.-]{1,20}$/);
    const statsArb = fc.record({
      games: fc.integer({ min: 0, max: 500 }),
      positions: fc.integer({ min: 0, max: 10_000 }),
      disagreements: fc.integer({ min: 0, max: 1000 }),
    });

    fc.assert(
      fc.property(
        fc.constantFrom<'lichess' | 'chesscom'>('lichess', 'chesscom'),
        usernameArb,
        statsArb,
        uniqueCardsArb(1, 5),
        fc.option(fc.boolean(), { nil: undefined }),
        fc.option(fc.integer({ min: 0, max: 2_000_000_000_000 }), { nil: undefined }),
        (source, username, stats, cards, excludeBullet, newestGameAt) => {
          const payload = {
            source,
            username: `  ${username}  `,
            settings: { delta: 200, thresholdWin: 10, depth: 12, skipMoves: 0 },
            stats,
            cards,
            excludeBullet,
            newestGameAt,
            injectedExtra: 'should-not-persist',
          };
          const res = validateDeck(payload);
          expect(res.ok).toBe(true);
          if (!res.ok) return;

          expect(res.value.username).toBe(username.toLowerCase());
          expect('injectedExtra' in res.value).toBe(false);
          expect(readStored(DeckSchema, JSON.stringify(res.value), 'deck')).toEqual(res.value);
        },
      ),
      { numRuns: 60 },
    );
  });

  it('mergeIntoDeck preserves uniqueness, descending winDrop order, exact stats, newestGameAt, and cap', () => {
    const poolCardArb = drillCardArb(fc.integer({ min: 1, max: 40 }).map((n) => `game${n}-${n}`));
    const cardListArb = fc.uniqueArray(poolCardArb, {
      minLength: 0,
      maxLength: 25,
      selector: (c) => c.id,
    });
    const statsArb = fc.record({
      games: fc.integer({ min: 0, max: 1000 }),
      positions: fc.integer({ min: 0, max: 50_000 }),
      disagreements: fc.integer({ min: 0, max: 5000 }),
      lost: fc.option(fc.integer({ min: 0, max: 1000 }), { nil: undefined }),
    });

    fc.assert(
      fc.property(
        cardListArb,
        cardListArb,
        statsArb,
        statsArb,
        fc.option(fc.integer({ min: 1, max: 2_000_000_000_000 }), { nil: undefined }),
        fc.option(fc.integer({ min: 1, max: 2_000_000_000_000 }), { nil: undefined }),
        (baseCards, addCards, baseStats, addStats, baseNewest, addNewest) => {
          const baseDeck: Deck = {
            v: 1,
            source: 'lichess',
            username: 'alice',
            settings: { delta: 200, thresholdWin: 10, depth: 12, skipMoves: 0 },
            stats: baseStats,
            cards: baseCards,
            createdAt: '2026-01-01T00:00:00.000Z',
            newestGameAt: baseNewest,
          };
          const addition: DeckAddition = {
            cards: addCards,
            stats: addStats,
            newestGameAt: addNewest,
          };
          const now = new Date('2026-06-01T12:00:00.000Z');
          const { deck: merged, added } = mergeIntoDeck(baseDeck, addition, now);

          // Cap & uniqueness
          expect(merged.cards.length).toBeLessThanOrEqual(LIMITS.cardsPerDeck);
          const ids = merged.cards.map((c) => c.id);
          expect(new Set(ids).size).toBe(ids.length);

          // Sorted descending by winDrop
          for (let i = 1; i < merged.cards.length; i++) {
            const prev = winDrop(merged.cards[i - 1].evalTarget, merged.cards[i - 1].evalPlayed);
            const curr = winDrop(merged.cards[i].evalTarget, merged.cards[i].evalPlayed);
            expect(prev).toBeGreaterThanOrEqual(curr);
          }

          // Exact `added` count
          const baseIds = new Set(baseCards.map((c) => c.id));
          const expectedAdded = merged.cards.filter((c) => !baseIds.has(c.id)).length;
          expect(added).toBe(expectedAdded);

          // Exact stat summation
          expect(merged.stats.games).toBe(baseStats.games + addStats.games);
          expect(merged.stats.positions).toBe(baseStats.positions + addStats.positions);
          expect(merged.stats.disagreements).toBe(baseStats.disagreements + addStats.disagreements);
          if (baseStats.lost !== undefined || addStats.lost !== undefined) {
            expect(merged.stats.lost).toBe((baseStats.lost ?? 0) + (addStats.lost ?? 0));
          } else {
            expect(merged.stats.lost).toBeUndefined();
          }

          // newestGameAt monotonicity
          if (baseNewest === undefined && addNewest === undefined) {
            expect(merged.newestGameAt).toBeUndefined();
          } else {
            expect(merged.newestGameAt).toBe(Math.max(baseNewest ?? 0, addNewest ?? 0));
          }

          expect(merged.updatedAt).toBe(now.toISOString());
        },
      ),
    );
  });

  it('mergeIntoDeck enforces LIMITS.cardsPerDeck and keeps the biggest misses', () => {
    const makeCard = (n: number, evalTarget: number, evalPlayed: number): DrillCard => ({
      id: `g${n}-1`,
      fen: START_FEN,
      ply: 1,
      color: 'w',
      played: { uci: 'e2e4', san: 'e4' },
      target: { uci: 'd2d4', san: 'd4', prob: 0.5 },
      evalPlayed,
      evalTarget,
      userElo: 1500,
      targetElo: 1700,
      oppElo: 1500,
      opponent: 'bob',
      speed: 'blitz',
    });

    const baseCards = Array.from({ length: LIMITS.cardsPerDeck }, (_, i) => makeCard(i, 100, 0));
    const bigMiss = makeCard(LIMITS.cardsPerDeck + 1, 500, -500);
    const tinyMiss = makeCard(LIMITS.cardsPerDeck + 2, 10, 0);
    const baseDeck: Deck = {
      v: 1,
      source: 'lichess',
      username: 'alice',
      settings: { delta: 200, thresholdWin: 10, depth: 12, skipMoves: 0 },
      stats: { games: 10, positions: 100, disagreements: 10 },
      cards: baseCards,
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const { deck, added } = mergeIntoDeck(
      baseDeck,
      { cards: [bigMiss, tinyMiss], stats: { games: 1, positions: 10, disagreements: 2 } },
      new Date('2026-06-01T00:00:00.000Z'),
    );
    expect(deck.cards.length).toBe(LIMITS.cardsPerDeck);
    expect(added).toBe(1);
    expect(deck.cards[0].id).toBe(bigMiss.id);
    expect(deck.cards.some((c) => c.id === tinyMiss.id)).toBe(false);
  });
});

// ── Blunder Watch scoring properties ────────────────────────────────────────

describe('Blunder Watch calculateScore properties', () => {
  const flagArb = fc.record({
    moveIndex: fc.integer({ min: 0, max: 12 }),
    reactionTimeMs: fc.oneof(fc.integer({ min: 400, max: 600 }), fc.integer({ min: 0, max: 5000 })),
  });

  it('conserves blunder counts, sorts chronologically, deducts 30 per false positive, and uses first flag per move', () => {
    fc.assert(
      fc.property(
        fc.array(flagArb, { maxLength: 30 }),
        fc.uniqueArray(fc.integer({ min: 0, max: 12 }), { maxLength: 8 }),
        fc.array(fc.integer({ min: -1000, max: 1000 }), { minLength: 16, maxLength: 16 }),
        (flags, blunders, evals) => {
          const result = calculateScore(flags, blunders, evals);

          expect(result.blundersCaught + result.blundersMissed).toBe(blunders.length);
          expect(result.blunderResults.length).toBe(blunders.length);

          // Sorted chronologically
          for (let i = 1; i < result.blunderResults.length; i++) {
            expect(result.blunderResults[i].moveIndex).toBeGreaterThan(result.blunderResults[i - 1].moveIndex);
          }

          // Exact totalScore decomposition
          const blunderPoints = result.blunderResults.reduce((s, r) => s + r.points, 0);
          expect(result.totalScore).toBe(blunderPoints - 30 * result.falsePositives);

          // False positives count matches flags outside blunderIndices
          const blunderSet = new Set(blunders);
          expect(result.falsePositives).toBe(flags.filter((f) => !blunderSet.has(f.moveIndex)).length);

          // Each caught blunder uses the FIRST flag's reaction time & exact tier points
          for (const br of result.blunderResults) {
            const first = flags.find((f) => f.moveIndex === br.moveIndex);
            if (!first) {
              expect(br.outcome).toBe('missed');
              expect(br.points).toBe(0);
            } else {
              expect(br.reactionTimeMs).toBe(first.reactionTimeMs);
              const expectedPoints = first.reactionTimeMs <= 500 ? 100 : first.reactionTimeMs <= 1000 ? 90 : 80;
              expect(br.points).toBe(expectedPoints);
            }
          }
        },
      ),
    );
  });

  it('never rewards a slower reaction time with more points', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 3000 }), fc.integer({ min: 0, max: 3000 }), (a, b) => {
        const fast = Math.min(a, b);
        const slow = Math.max(a, b);
        const evals = [0, -400];
        const rFast = calculateScore([{ moveIndex: 1, reactionTimeMs: fast }], [1], evals);
        const rSlow = calculateScore([{ moveIndex: 1, reactionTimeMs: slow }], [1], evals);
        expect(rFast.totalScore).toBeGreaterThanOrEqual(rSlow.totalScore);
      }),
    );
  });
});

// ── Book Club normalizeBallot properties ────────────────────────────────────

describe('Book Club normalizeBallot properties', () => {
  it('never throws on arbitrary JSON and normalizes legacy string down votes identically to single-element arrays', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        const out = normalizeBallot(value);
        if (out !== null) {
          expect(Array.isArray(out.up)).toBe(true);
          expect(Array.isArray(out.down)).toBe(true);
          expect(out.up.length).toBeLessThanOrEqual(30);
          expect(out.down.length).toBeLessThanOrEqual(30);
        }
      }),
    );

    const idArb = fc.stringMatching(/^[1-9][0-9]?$/);
    fc.assert(
      fc.property(fc.array(idArb, { maxLength: 30 }), idArb, (up, down) => {
        expect(normalizeBallot({ up, down })).toEqual(normalizeBallot({ up, down: [down] }));
      }),
    );
  });
});
