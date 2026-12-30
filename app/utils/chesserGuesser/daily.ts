/** Centipawns off; lower is better. */
export function calculatePuzzleScore(guess: number, actual: number): number {
  return Math.abs(guess - actual);
}
