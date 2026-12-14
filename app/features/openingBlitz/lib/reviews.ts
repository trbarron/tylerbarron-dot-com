// Local calendar days, so a 23- or 25-hour day still advances the schedule once.
import { positionWeight } from './scheduler';
import { CLOCK_SECONDS, type AnswerLog, type InputMode, type PositionStats, type Repertoire } from './types';

const INTERVALS = [1, 3, 7, 14, 30];
export const REVIEW_LIMIT = 10;

export function localDay(ms: number): number {
  const date = new Date(ms);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

export interface ReviewCard {
  repertoireId: string;
  key: string;
  moves: string;
  level: number;
  lastDay: number;
  due: number;
  missed: boolean;
}

export interface Recall {
  days: number;
  input: InputMode;
}

export function signature(book: string[]) {
  return [...book].sort().join(' ');
}

export function matches(rep: Repertoire, card: ReviewCard) {
  const node = rep.nodes[card.key];
  return node?.turn === rep.side && signature(node.edges.map((e) => e.san)) === card.moves;
}

export function enroll(rep: Repertoire, key: string, today: number): ReviewCard {
  return {
    repertoireId: rep.id,
    key,
    moves: signature(rep.nodes[key].edges.map((e) => e.san)),
    level: -1,
    lastDay: today,
    due: today,
    missed: false,
  };
}

/** Only first attempts count. Early hits do nothing. Even an early miss resets the interval. */
export function schedule(previous: ReviewCard | undefined, repertoireId: string, answer: AnswerLog, input: InputMode) {
  const moves = signature(answer.book);
  const old = previous?.moves === moves ? previous : undefined;
  const today = localDay(answer.at);
  const missed = answer.outcome !== 'right';
  if (old && !missed && old.due > today) return { card: old };
  const recall = old && old.level >= 0 && old.due <= today ? { days: today - old.lastDay, input } : undefined;
  const level = !old || missed ? 0 : Math.min(old.level + 1, INTERVALS.length - 1);
  return {
    card: { repertoireId, key: answer.key, moves, level, lastDay: today, due: today + INTERVALS[level], missed },
    recall,
  };
}

export function dueKeys(cards: ReviewCard[], today: number, stats: PositionStats) {
  const state = { stats, seenThisRun: new Set<string>(), clockMs: CLOCK_SECONDS * 1000 };
  return cards
    .filter((c) => c.due <= today)
    .sort(
      (a, b) =>
        a.due - b.due ||
        Number(b.missed) - Number(a.missed) ||
        positionWeight(b.key, state) - positionWeight(a.key, state),
    )
    .map((c) => c.key);
}
