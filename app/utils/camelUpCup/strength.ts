// What the Camel Up Cup page's standings and head-to-head table show, worked out from the board.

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
