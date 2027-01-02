import type { GameMode } from './types';

/** A finished guess. Evals are in centipawns, from White's side. */
export interface Round {
  fen: string;
  eval: number;
  guess: number;
  mode: GameMode;
}

/** How many rounds of each mode can be reviewed. */
const KEPT: Record<GameMode, number> = { endless: 15, daily: 4 };

/** Evals this close to 0 favour neither side. */
const EVEN = 20;

/** Endless counts a guess that favours the same side as the engine, or neither when it's about even. */
export function isCorrectSide(guess: number, actual: number): boolean {
  if (Math.abs(actual) < EVEN) return Math.abs(guess) < EVEN;
  return actual > 0 ? guess > 0 : guess < 0;
}

/** Newest first. Each mode drops only its own oldest round. */
export function addRound(rounds: Round[], round: Round): Round[] {
  let kept = 0;
  return [round, ...rounds].filter((r) => r.mode !== round.mode || ++kept <= KEPT[r.mode]);
}
