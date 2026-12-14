// Per-position practice stats. Lifetime totals are kept for the record, but
// grades and practice weighting read only the last few answers, so a position
// you've since learned stops counting as weak.

import type { AnswerLog, PositionKey, PositionStat, PositionStats, Repertoire } from './types';

/**
 * A book's only first move (1.e4 in a White book). Every line starts with it, so
 * it's logged like any answer but left out of progress, stats and reviews.
 */
export function isForcedStart(rep: Repertoire, key: PositionKey): boolean {
  const node = rep.nodes[key];
  return key === rep.rootKey && node?.turn === rep.side && node.edges.length === 1;
}

/** The same check from an answer alone: no moves played yet and one book move. */
export function isForcedAnswer(answer: Pick<AnswerLog, 'moves' | 'book'>): boolean {
  return answer.moves.length === 0 && answer.book.length === 1;
}

/** How many of a position's answers count towards its grade and practice weight. */
export const RECENT_ANSWERS = 5;

/** Answers, misses and the mean right-answer time over a position's recent answers. */
export interface AnswerTotals {
  seen: number;
  missed: number;
  avgMs: number;
}

/** A position's recent answers; stats saved before `recent` existed fall back to the lifetime totals. */
export function recentOf(s: PositionStat): AnswerTotals {
  if (!s.recent) return { seen: s.seen, missed: s.missed, avgMs: s.avgMs };
  const hits = s.recent.filter((ms): ms is number => ms !== null);
  const avgMs = hits.length ? hits.reduce((a, b) => a + b, 0) / hits.length : 0;
  return { seen: s.recent.length, missed: s.recent.length - hits.length, avgMs };
}

/** Record an answer at `key`: its time in ms, or null for a miss. */
export function recordStat(stats: PositionStats, key: PositionKey, ms: number | null): PositionStats {
  return { ...stats, [key]: updateStat(stats[key], ms) };
}

export function updateStat(previous: PositionStat | undefined, ms: number | null): PositionStat {
  const prev = previous ?? { seen: 0, missed: 0, avgMs: 0 };
  const hits = prev.seen - prev.missed;
  const recent = [...(prev.recent ?? []), ms].slice(-RECENT_ANSWERS);
  return ms === null
    ? { ...prev, seen: prev.seen + 1, missed: prev.missed + 1, recent }
    : { seen: prev.seen + 1, missed: prev.missed, avgMs: (prev.avgMs * hits + ms) / (hits + 1), recent };
}
