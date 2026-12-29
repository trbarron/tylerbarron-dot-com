/**
 * Today's date in UTC, as YYYY-MM-DD. The page and the server both use this, so
 * they agree on the day's puzzles whatever timezone the player is in.
 */
export function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Centipawns off; lower is better. */
export function calculatePuzzleScore(guess: number, actual: number): number {
  return Math.abs(guess - actual);
}
