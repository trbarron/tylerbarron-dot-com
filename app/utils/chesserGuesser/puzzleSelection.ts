import type { ChessPuzzle, DailyPuzzleSet } from './types';
import { createSeededRandom, dateSeed, getTodayDateString } from './seededRandom';

/** Deterministically pick 4 puzzle indices (one per quarter) for a YYYY-MM-DD date. */
export function selectDailyPuzzleIndices(dateString: string, totalPuzzles: number = 400): number[] {
  const seed = dateSeed(dateString);
  const rng = createSeededRandom(seed);

  const indices: number[] = [];
  const quarterSize = Math.floor(totalPuzzles / 4);

  for (let quarter = 0; quarter < 4; quarter++) {
    const start = quarter * quarterSize;
    const end = quarter === 3 ? totalPuzzles : (quarter + 1) * quarterSize;
    const index = start + Math.floor(rng() * (end - start));
    indices.push(index);
  }

  return indices;
}

/** Legacy helper for selecting from a full in-memory puzzle array (unused in production). */
export function selectDailyPuzzles(
  allPuzzles: ChessPuzzle[],
  dateString: string = getTodayDateString(),
): DailyPuzzleSet {
  const seed = dateSeed(dateString);
  const _rng = createSeededRandom(seed);

  const indices = selectDailyPuzzleIndices(dateString, allPuzzles.length);
  const selectedPuzzles = indices.map((i) => allPuzzles[i]);

  return {
    date: dateString,
    puzzles: selectedPuzzles,
    seed,
  };
}

export function calculatePuzzleScore(guess: number, actual: number): number {
  return Math.abs(guess - actual);
}

export function validateDeterminism(totalPuzzles: number = 400): boolean {
  const date = '2024-01-15';

  const indices1 = selectDailyPuzzleIndices(date, totalPuzzles);
  const indices2 = selectDailyPuzzleIndices(date, totalPuzzles);

  if (indices1.length !== indices2.length) return false;

  for (let i = 0; i < indices1.length; i++) {
    if (indices1[i] !== indices2[i]) return false;
  }

  return true;
}
