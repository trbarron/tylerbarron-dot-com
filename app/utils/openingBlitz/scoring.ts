// Scoring rules, shared by the drill and the leaderboard's check of posted runs.

import { MAX_MULTIPLIER, MULTIPLIER_EVERY } from './types';

/** The multiplier the next right answer scores at: up one every MULTIPLIER_EVERY right in a row. */
export function multiplier(streak: number): number {
  return Math.min(MAX_MULTIPLIER, 1 + Math.floor(streak / MULTIPLIER_EVERY));
}

/** The most `correct` right answers can score: all in a row, each worth the 2 of an "Out of book" call. */
export function maxScore(correct: number): number {
  const ramp = MULTIPLIER_EVERY * (MAX_MULTIPLIER - 1);
  let points = 0;
  for (let i = 0; i < Math.min(correct, ramp); i++) points += 2 * multiplier(i);
  return points + 2 * MAX_MULTIPLIER * Math.max(0, correct - ramp);
}
