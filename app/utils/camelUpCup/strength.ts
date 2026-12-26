// What the Camel Up Cup page's strength charts draw, worked out from the board.

import type { Leaderboard, LeaderboardBot } from './types';

/** Standing order: best Elo first, ties broken by win %. Falls back to win %
 *  alone on pre-rating boards where no bot has an Elo yet. */
export function compareStanding(a: LeaderboardBot, b: LeaderboardBot, hasElo: boolean): number {
  if (!hasElo) return b.winPct - a.winPct;
  const eloDiff = (b.elo ?? -Infinity) - (a.elo ?? -Infinity);
  return eloDiff !== 0 ? eloDiff : b.winPct - a.winPct;
}

function byStanding(board: Leaderboard): LeaderboardBot[] {
  const hasElo = board.bots.some((bot) => typeof bot.elo === 'number');
  return [...board.bots].sort((a, b) => compareStanding(a, b, hasElo));
}

export interface RatingRange {
  name: string;
  elo: number;
  low: number;
  high: number;
}

export interface RatingRanges {
  bots: RatingRange[];
  /** The axis, on round numbers that hold every range. */
  min: number;
  max: number;
  ticks: number[];
}

const TICK = 50;

/** Bots with a rating range, best first, or null when the board has fewer than two. */
export function ratingRanges(board: Leaderboard): RatingRanges | null {
  const bots = byStanding(board).flatMap(({ name, elo, eloLow, eloHigh }) =>
    elo != null && eloLow != null && eloHigh != null ? [{ name, elo, low: eloLow, high: eloHigh }] : [],
  );
  if (bots.length < 2) return null;
  const min = Math.floor(Math.min(...bots.map((b) => b.low)) / TICK) * TICK;
  const max = Math.max(min + TICK, Math.ceil(Math.max(...bots.map((b) => b.high)) / TICK) * TICK);
  // At most seven labels, so they fit on a phone.
  const step = TICK * Math.ceil((max - min) / TICK / 6);
  const ticks: number[] = [];
  for (let v = min; v <= max; v += step) ticks.push(v);
  return { bots, min, max, ticks };
}

export interface HeadToHeadCell {
  /** How often the row's bot finished ahead, 0 to 100. */
  pct: number;
  games: number;
}

export interface HeadToHeadRows {
  names: string[];
  /** Row by column, in the order of `names`. Null on the diagonal and for pairs without a result. */
  cells: (HeadToHeadCell | null)[][];
}

/** Every pair both ways round, best bot first, or null when the board has no pairs. */
export function headToHeadTable(board: Leaderboard): HeadToHeadRows | null {
  const pairs = new Map<string, HeadToHeadCell>();
  for (const { bot, opponent, games, aheadPct } of board.headToHead ?? []) {
    pairs.set(`${bot}\0${opponent}`, { pct: aheadPct, games });
    pairs.set(`${opponent}\0${bot}`, { pct: 100 - aheadPct, games });
  }
  const listed = board.bots.map((bot) => bot.name);
  const paired = new Set(listed.filter((a) => listed.some((b) => a !== b && pairs.has(`${a}\0${b}`))));
  if (paired.size === 0) return null;
  const names = byStanding(board).flatMap(({ name }) => (paired.has(name) ? [name] : []));
  return { names, cells: names.map((a) => names.map((b) => (a === b ? null : (pairs.get(`${a}\0${b}`) ?? null)))) };
}
