// Out-of-book deviations: the opponent plays a likely human move the
// repertoire doesn't cover (picked with Maia), and the player's reply is graded
// with Stockfish.

import { winDrop } from '~/utils/chess/winChance';

/** A deviation must be at least this likely at the chosen rating, so it's a move people really play. */
export const DEVIATION_MIN_PROB = 0.08;
/** An off-book reply that gives up more win chance than this (points, 0–100) is a blunder. */
export const OFF_BOOK_MAX_LOSS = 5;

export interface MovePrediction {
  uci: string;
  prob: number;
}

/** Maia's most likely move that isn't in the book, if one is likely enough. */
export function pickDeviation(
  predictions: MovePrediction[],
  bookUcis: string[],
  minProb = DEVIATION_MIN_PROB,
): MovePrediction | null {
  const book = new Set(bookUcis);
  let best: MovePrediction | null = null;
  for (const p of predictions) {
    if (book.has(p.uci) || p.prob < minProb) continue;
    if (!best || p.prob > best.prob) best = p;
  }
  return best;
}

export interface OffBookGrade {
  verdict: 'good' | 'blunder';
  /** Stockfish's choice. */
  best: string;
  /** Win chance given up against the best move, 0–100. */
  loss: number;
}

/**
 * Grade the player's reply from Stockfish's scores of the position's moves
 * (centipawns, mover's side). Null if the reply or every score is missing.
 */
export function gradeOffBook(
  scores: Map<string, number>,
  played: string,
  maxLoss = OFF_BOOK_MAX_LOSS,
): OffBookGrade | null {
  const mine = scores.get(played);
  if (mine === undefined) return null;
  let best = played;
  let bestCp = mine;
  for (const [uci, cp] of scores) {
    if (cp > bestCp) {
      best = uci;
      bestCp = cp;
    }
  }
  const loss = Math.max(0, winDrop(bestCp, mine));
  return { verdict: loss <= maxLoss ? 'good' : 'blunder', best, loss };
}

/** Stockfish's top move from a set of scores. */
export function topMove(scores: Map<string, number>): string | null {
  let best: string | null = null;
  let bestCp = -Infinity;
  for (const [uci, cp] of scores) {
    if (cp > bestCp) {
      best = uci;
      bestCp = cp;
    }
  }
  return best;
}
