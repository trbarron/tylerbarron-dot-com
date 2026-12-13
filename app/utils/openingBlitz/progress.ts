// Where a player is strong and weak in a repertoire, from each position's
// recent answers (stats.ts), so a position stops counting as weak once it's
// learned. Positions are grouped by opening family: the part of the Lichess
// name before the colon ("Sicilian Defense", "Scotch Game").

import type { OpeningName } from './openingNames';
import { formatLine } from './pgnTree';
import { buildIndex, pathTo } from './scheduler';
import { isForcedStart, recentOf } from './stats';
import { CLOCK_SECONDS, type PositionKey, type PositionStats, type Repertoire } from './types';

export type Grade = 'weak' | 'shaky' | 'strong' | 'new';

/** Right this often, and quickly, to be strong; below WEAK_ACCURACY is weak. */
export const STRONG_ACCURACY = 0.9;
export const WEAK_ACCURACY = 0.7;
/** Slower than half the shot clock on average is shaky, however accurate. */
export const SLOW_MS = (CLOCK_SECONDS * 1000) / 2;
/** Fewer answers than this in an opening and it's too soon to say. */
export const MIN_ANSWERS = 3;
export const WEAKEST_SHOWN = 10;

/** The name of positions no opening name covers: the starting position, mostly. */
export const UNNAMED = 'First move';

export interface Totals {
  /** Recent answers given, and how many were wrong. */
  seen: number;
  missed: number;
  /** Right answers' mean time; null without one. */
  avgMs: number | null;
}

export interface OpeningProgress extends Totals {
  name: string;
  /** The ECO code of its shallowest position. */
  eco: string;
  positions: number;
  practised: number;
  grade: Grade;
}

export interface PositionProgress extends Totals {
  key: PositionKey;
  /** The moves to it, e.g. "1. e4 c5"; empty for the starting position. */
  line: string;
  book: string[];
}

export interface Progress extends Totals {
  positions: number;
  practised: number;
  openings: OpeningProgress[];
  /** The positions most worth practising: most missed, then slowest. */
  weakest: PositionProgress[];
}

export const accuracyOf = (t: Totals) => (t.seen ? (t.seen - t.missed) / t.seen : null);

export function gradeOf(t: Totals): Grade {
  const accuracy = accuracyOf(t);
  if (t.seen < MIN_ANSWERS || accuracy === null) return 'new';
  if (accuracy < WEAK_ACCURACY) return 'weak';
  if (accuracy < STRONG_ACCURACY || (t.avgMs ?? 0) > SLOW_MS) return 'shaky';
  return 'strong';
}

/** Sum answers, averaging time over right answers only (that's what avgMs is per position). */
function add(into: Totals & { hitMs: number }, s: { seen: number; missed: number; avgMs: number }) {
  const hits = s.seen - s.missed;
  into.seen += s.seen;
  into.missed += s.missed;
  into.hitMs += s.avgMs * hits;
  into.avgMs = into.seen - into.missed ? into.hitMs / (into.seen - into.missed) : null;
}

const GRADE_ORDER: Record<Grade, number> = { weak: 0, shaky: 1, strong: 2, new: 3 };

export function repertoireProgress(
  rep: Repertoire,
  stats: PositionStats,
  names: Map<PositionKey, OpeningName> | null,
): Progress {
  const index = buildIndex(rep, null);
  const rootFen = rep.nodes[rep.rootKey].fen;
  const all = { seen: 0, missed: 0, avgMs: null as number | null, hitMs: 0 };
  let practised = 0;
  const groups = new Map<string, OpeningProgress & { hitMs: number; minPly?: number }>();
  const scored: { position: PositionProgress; weight: number }[] = [];

  const decisions = index.decisions.filter((key) => !isForcedStart(rep, key));
  for (const key of decisions) {
    const node = rep.nodes[key];
    const opening = names?.get(key);
    const name = opening ? opening.name.split(':')[0] : UNNAMED;
    let group = groups.get(name);
    if (!group) {
      const eco = opening?.eco ?? '';
      group = { name, eco, positions: 0, practised: 0, seen: 0, missed: 0, avgMs: null, grade: 'new', hitMs: 0 };
      group.minPly = node.minPly;
      groups.set(name, group);
    } else if (opening && node.minPly < (group.minPly ?? Infinity)) {
      group.eco = opening.eco;
      group.minPly = node.minPly;
    }
    group.positions++;

    if (!stats[key]?.seen) continue;
    const s = recentOf(stats[key]);
    practised++;
    group.practised++;
    add(group, s);
    add(all, s);
    // Misses count most; a slow right answer counts for up to half a miss.
    const weight = s.missed / s.seen + 0.5 * Math.min(1, s.avgMs / (2 * SLOW_MS));
    if (s.seen >= 2 && (s.missed > 0 || s.avgMs > SLOW_MS)) {
      const line = formatLine(
        rootFen,
        pathTo(index, key).map((p) => p.san),
      );
      const avgMs = s.seen > s.missed ? s.avgMs : null;
      const position = { key, line, book: node.edges.map((e) => e.san), seen: s.seen, missed: s.missed, avgMs };
      scored.push({ position, weight });
    }
  }

  const openings = [...groups.values()]
    .map((g) => ({
      name: g.name,
      eco: g.eco,
      positions: g.positions,
      practised: g.practised,
      seen: g.seen,
      missed: g.missed,
      avgMs: g.avgMs,
      grade: gradeOf(g),
    }))
    .sort((a, b) => GRADE_ORDER[a.grade] - GRADE_ORDER[b.grade] || b.positions - a.positions);
  const weakest = scored
    .sort((a, b) => b.weight - a.weight)
    .slice(0, WEAKEST_SHOWN)
    .map((w) => w.position);

  return {
    seen: all.seen,
    missed: all.missed,
    avgMs: all.avgMs,
    positions: decisions.length,
    practised,
    openings,
    weakest,
  };
}
