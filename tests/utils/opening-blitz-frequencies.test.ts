import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  opponentChoices,
  pickByFrequency,
  pickFrequencyStart,
  planFrequencies,
  ratingBand,
  type FrequencyTable,
} from '~/features/opening-blitz/lib/frequencies';
import { buildRepertoire, parsePgn, positionKey, START_FEN } from '~/features/opening-blitz/lib/pgn-tree';
import { buildIndex, openingBranches } from '~/features/opening-blitz/lib/scheduler';
import { STARTERS } from '~/features/opening-blitz/lib/starters';
import { parsePrefs } from '~/features/opening-blitz/lib/storage';
import { DEFAULT_CONFIG } from '~/features/opening-blitz/lib/types';

function black(pgn: string) {
  return buildRepertoire(parsePgn(pgn), { side: 'black', name: 'Black', source: 'pgn' });
}

describe('reply settings', () => {
  const prefs = (config: object) => parsePrefs(JSON.stringify({ config })).config;
  it('defaults to Lichess, including previously enabled Elo weighting', () => {
    expect(parsePrefs(null).config).toEqual(DEFAULT_CONFIG);
    // A mode removed in December 2026, still saved in some browsers.
    expect(prefs({ mode: 'recognition' }).mode).toBe('timed');
    expect(DEFAULT_CONFIG.replyMode).toBe('lichess');
    expect(prefs({ maiaWeighting: true, elo: 1800 })).toMatchObject({ replyMode: 'lichess', elo: 1800 });
    expect(prefs({ maiaWeighting: false }).replyMode).toBe('adaptive');
    expect(prefs({ replyMode: 'lichess', maiaWeighting: false }).replyMode).toBe('lichess');
    expect(prefs({ replyMode: 'adaptive' }).replyMode).toBe('adaptive');
  });

  it.each([
    [600, 0],
    [999, 0],
    [1000, 1000],
    [1500, 1400],
    [1600, 1600],
    [2400, 2200],
    [2500, 2500],
    [2600, 2500],
  ])('maps %i to the band starting at %i', (elo, lower) => expect(ratingBand(elo).lower).toBe(lower));
});

describe('proportional opponent replies', () => {
  const rep = black('1. e4 (1. d4 d5) e5 2. Nf3 Nc6 *');
  const root = rep.nodes[rep.rootKey];
  const index = buildIndex(rep, null);
  const table = { [rep.rootKey]: { e2e4: 80, d2d4: 20, c2c4: 900 } };

  it('draws 80/20 across the book, independent of line lengths and out-of-book counts', () => {
    const { weights, needsMaia } = planFrequencies(opponentChoices(index), table);
    expect(needsMaia).toBe(false);
    const draws = Array.from(
      { length: 1000 },
      (_, i) => pickByFrequency(root.edges, weights[root.key], () => (i + 0.5) / 1000).san,
    );
    expect(draws.filter((san) => san === 'e4')).toHaveLength(800);
    expect(draws.filter((san) => san === 'd4')).toHaveLength(200);
  });

  it('uses Maia for missing or incomplete choices, without a floor or a practice bonus', () => {
    for (const data of [{}, { [root.key]: { e2e4: 10 } }]) {
      const plan = planFrequencies(opponentChoices(index), data);
      expect(plan.needsMaia).toBe(true);
      expect(plan.weights[root.key]).toBeUndefined();
    }
    expect(pickByFrequency(root.edges, { e2e4: 0.999, d2d4: 0.001 }, () => 0.998).san).toBe('e4');
    expect(pickByFrequency(root.edges, undefined, () => 0.51).san).toBe('d4');
  });

  it('keeps observed choices when only a deeper position needs Maia', () => {
    const book = black('1. e4 (1. d4 d5) e5 2. Nf3 (2. Nc3 Nf6) Nc6 *');
    const plan = planFrequencies(opponentChoices(buildIndex(book, null)), table);
    expect(plan.weights).toEqual(table);
    expect(plan.needsMaia).toBe(true);
    expect(plan.missingStarts).toEqual([]);
  });

  it('conditions filtered starts on the selected moves and counts each first move only once', () => {
    const book = black('1. e4 (1. d4 d5 2. c4 e6) (1. c4 e5 2. Nc3 Nf6) e5 (1... c5 2. Nf3 d6) 2. Nf3 Nc6 *');
    const ids = openingBranches(book)
      .filter((b) => !b.id.startsWith('c2c4'))
      .map((b) => b.id);
    const filtered = buildIndex(book, ids);
    expect(filtered.starts).toHaveLength(3);
    expect(planFrequencies(opponentChoices(filtered), {}).missingStarts).toEqual([book.rootKey]);
    const plan = planFrequencies(opponentChoices(filtered), { [book.rootKey]: { e2e4: 80, d2d4: 20 } });
    expect(plan.needsMaia).toBe(false);
    expect(pickFrequencyStart(filtered, plan.weights, () => 0.79).path[0].san).toBe('e4');
    expect(pickFrequencyStart(filtered, plan.weights, () => 0.8).path[0].san).toBe('d4');
    expect(planFrequencies(opponentChoices(buildIndex(book, [ids[0]])), {}).needsMaia).toBe(false);
  });
});

function readBand(lower: number): FrequencyTable {
  const file = new URL(`../../app/features/opening-blitz/lib/frequencies/${lower}.bin`, import.meta.url);
  return JSON.parse(gunzipSync(readFileSync(file)).toString());
}

describe('published blitz counts', () => {
  it('has all nine bands with distinct first-move counts', () => {
    const counts = new Set<number>();
    for (const lower of [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500]) {
      const root = readBand(lower)[positionKey(START_FEN)];
      expect(root.e2e4).toBeGreaterThan(root.d2d4);
      expect(root.d2d4).toBeGreaterThan(0);
      counts.add(root.e2e4);
    }
    expect(counts.size).toBe(9);
  });

  it('covers all 52 choices in the two short books at the default rating without Maia', async () => {
    const table = readBand(ratingBand(DEFAULT_CONFIG.elo).lower);
    let choices = 0;
    for (const starter of STARTERS.filter((s) => !s.id.endsWith('-full'))) {
      const book = buildRepertoire(parsePgn(await starter.loadPgn()), { ...starter, source: 'starter' });
      const plan = planFrequencies(opponentChoices(buildIndex(book, null)), table);
      expect(plan.needsMaia).toBe(false);
      for (const key of Object.keys(plan.weights)) choices += book.nodes[key].edges.length;
    }
    expect(choices).toBe(52);
  });
});
