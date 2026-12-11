import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { buildRepertoire, parsePgn, positionKey } from '~/utils/openingBlitz/pgnTree';
import {
  bookEdge,
  buildIndex,
  maiaFactor,
  openingBranches,
  pathTo,
  pickOpponentEdge,
  pickSprintTarget,
  pickWeighted,
  positionWeight,
  sprintStart,
  type ScheduleState,
} from '~/utils/openingBlitz/scheduler';
import type { PositionKey, Repertoire, Side } from '~/utils/openingBlitz/types';

const WHITE_PGN = '1. e4 e5 (1... c5 2. Nf3 d6 3. d4) (1... e6 2. d4 d5 3. Nc3) 2. Nf3 Nc6 (2... Nf6 3. Nxe5) 3. Bb5 *';

function rep(pgn: string, side: Side): Repertoire {
  return buildRepertoire(parsePgn(pgn), { name: 'test', side, source: 'pgn', id: 'r' });
}

function keyAfter(sans: string[]): PositionKey {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  return positionKey(chess.fen());
}

function sched(patch: Partial<ScheduleState> = {}): ScheduleState {
  return { seenThisRun: new Set(), stats: {}, clockMs: 5000, ...patch };
}

/** A fixed sequence of "random" numbers, repeating. */
function seq(...values: number[]) {
  let i = 0;
  return () => values[i++ % values.length];
}

describe('openingBranches', () => {
  it('splits a White repertoire at the opponent’s first reply', () => {
    const branches = openingBranches(rep(WHITE_PGN, 'white'));
    expect(branches.map((b) => b.label)).toEqual(['1. e4 e5', '1. e4 c5', '1. e4 e6']);
    expect(branches.map((b) => b.lineCount)).toEqual([2, 1, 1]);
    expect(branches[0].id).toBe('e2e4 e7e5');
  });

  it('goes deeper when the first two plies don’t split', () => {
    const branches = openingBranches(rep('1. e4 e5 2. Nf3 Nc6 (2... Nf6) *', 'white'));
    expect(branches.map((b) => b.label)).toEqual(['1. e4 e5 2. Nf3 Nc6', '1. e4 e5 2. Nf3 Nf6']);
  });
});

describe('buildIndex', () => {
  const r = rep(WHITE_PGN, 'white');

  it('covers the whole repertoire without a filter', () => {
    const index = buildIndex(r, null);
    expect(index.allowed.size).toBe(Object.keys(r.nodes).length);
    expect(index.starts).toEqual([{ key: r.rootKey, path: [] }]);
    // White's turns with a move to play: the root, then after each reply.
    expect(index.decisions).toHaveLength(8);
  });

  it('narrows to the chosen openings', () => {
    const sicilian = openingBranches(r).find((b) => b.label === '1. e4 c5')!;
    const index = buildIndex(r, [sicilian.id]);
    expect(index.starts.map((s) => s.key)).toEqual([keyAfter(['e4', 'c5'])]);
    expect(index.allowed.has(keyAfter(['e4', 'e5']))).toBe(false);
    expect(index.decisions.sort()).toEqual([keyAfter(['e4', 'c5']), keyAfter(['e4', 'c5', 'Nf3', 'd6'])].sort());
    // Paths still run from the root, through the branch.
    expect(pathTo(index, keyAfter(['e4', 'c5', 'Nf3', 'd6'])).map((s) => s.san)).toEqual(['e4', 'c5', 'Nf3', 'd6']);
  });

  it('ignores filter ids that no longer exist', () => {
    expect(buildIndex(r, ['gone']).starts).toEqual([{ key: r.rootKey, path: [] }]);
  });
});

describe('Branch Sprint and Full Line starts', () => {
  const r = rep(WHITE_PGN, 'white');
  const index = buildIndex(r, null);

  it('starts a sprint one opponent move before the target', () => {
    const target = keyAfter(['e4', 'e5', 'Nf3', 'Nf6']);
    const start = sprintStart(index, target);
    expect(start.key).toBe(keyAfter(['e4', 'e5', 'Nf3']));
    expect(start.path.map((s) => s.san)).toEqual(['e4', 'e5', 'Nf3']);
    expect(start.forced).toMatchObject({ san: 'Nf6', key: target });
  });

  it('starts on the spot when the target is the first move', () => {
    expect(sprintStart(index, r.rootKey)).toEqual({ key: r.rootKey, path: [] });
  });

  it('asks positions not yet asked this run first', () => {
    const fresh = keyAfter(['e4', 'e6', 'd4', 'd5']);
    const seenThisRun = new Set(index.decisions.filter((k) => k !== fresh));
    for (let i = 0; i < 20; i++) expect(pickSprintTarget(index, sched({ seenThisRun }), Math.random)).toBe(fresh);
  });

  it('weights toward missed and slow positions once all are asked', () => {
    const seenThisRun = new Set(index.decisions);
    const missed = keyAfter(['e4', 'c5']);
    const stats = Object.fromEntries(index.decisions.map((k) => [k, { seen: 10, missed: 0, avgMs: 500 }]));
    stats[missed] = { seen: 10, missed: 8, avgMs: 4000 };
    const counts = new Map<PositionKey, number>();
    let x = 0;
    const rng = () => (x = (x * 9301 + 49297) % 233280) / 233280;
    for (let i = 0; i < 2000; i++) {
      const k = pickSprintTarget(index, sched({ seenThisRun, stats }), rng);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const others = index.decisions.filter((k) => k !== missed).map((k) => counts.get(k) ?? 0);
    expect(counts.get(missed)!).toBeGreaterThan(3 * Math.max(...others));
  });

  it('weights practice by misses and speed', () => {
    const s = sched({ stats: { a: { seen: 4, missed: 0, avgMs: 0 }, b: { seen: 4, missed: 2, avgMs: 0 } } });
    expect(positionWeight('new', s)).toBe(3);
    expect(positionWeight('a', s)).toBe(1);
    expect(positionWeight('b', s)).toBe(3);
    expect(positionWeight('a', { ...s, stats: { a: { seen: 4, missed: 0, avgMs: 5000 } } })).toBe(2);
  });
});

describe('pickOpponentEdge', () => {
  const r = rep(WHITE_PGN, 'white');
  const index = buildIndex(r, null);
  const afterE4 = r.nodes[keyAfter(['e4'])];

  it('heads for lines not yet drilled this run', () => {
    const seenThisRun = new Set(index.decisions.filter((k) => k !== keyAfter(['e4', 'e6', 'd4', 'd5'])));
    seenThisRun.delete(keyAfter(['e4', 'e6']));
    const picks = new Set(
      Array.from({ length: 50 }, (_, i) => pickOpponentEdge(index, afterE4, sched({ seenThisRun }), seq(i / 50)).san),
    );
    // e6 has 4× the weight of each of the others.
    expect(pickOpponentEdge(index, afterE4, sched({ seenThisRun }), () => 0.5).san).toBe('e6');
    expect(picks).toEqual(new Set(['e5', 'c5', 'e6']));
  });

  it('weights replies by Maia, with a floor for rare ones', () => {
    const probs = { e7e5: 0.6, c7c5: 0.3, e7e6: 0 };
    expect(maiaFactor(0)).toBe(0.05);
    expect(maiaFactor(undefined)).toBe(0.05);
    const counts: Record<string, number> = {};
    for (let i = 0; i < 1000; i++) {
      const san = pickOpponentEdge(index, afterE4, sched(), seq((i + 0.5) / 1000), probs).san;
      counts[san] = (counts[san] ?? 0) + 1;
    }
    // e5 : c5 : e6 is 0.6 : 0.3 : 0.05 (the subtrees weigh the same otherwise).
    expect(counts.e5 / counts.c5).toBeCloseTo(2, 0);
    expect(counts.e6).toBeGreaterThan(30);
    expect(counts.e6).toBeLessThan(80);
  });

  it('stays inside the chosen openings', () => {
    const sicilian = openingBranches(r).find((b) => b.label === '1. e4 c5')!;
    const filtered = buildIndex(r, [sicilian.id]);
    // From the root (not in the filtered set) the filter still limits replies when it can.
    for (let i = 0; i < 10; i++) {
      const edge = pickOpponentEdge(filtered, r.nodes[keyAfter(['e4'])], sched(), seq(i / 10));
      expect(edge.san).toBe('c5');
    }
  });
});

describe('book moves', () => {
  it('accepts any of several repertoire moves at one position', () => {
    const r = rep('1. e4 e5 2. Nf3 (2. Bc4) (2. Nc3) *', 'white');
    const node = r.nodes[keyAfter(['e4', 'e5'])];
    expect(bookEdge(node, 'g1f3')?.san).toBe('Nf3');
    expect(bookEdge(node, 'f1c4')?.san).toBe('Bc4');
    expect(bookEdge(node, 'b1c3')?.san).toBe('Nc3');
    expect(bookEdge(node, 'd2d4')).toBeUndefined();
  });
});

describe('pickWeighted', () => {
  it('picks by cumulative weight and falls back to uniform on zero weights', () => {
    expect(pickWeighted(['a', 'b'], [1, 3], () => 0.2)).toBe('a');
    expect(pickWeighted(['a', 'b'], [1, 3], () => 0.3)).toBe('b');
    expect(pickWeighted(['a', 'b'], [0, 0], () => 0.9)).toBe('b');
  });
});
