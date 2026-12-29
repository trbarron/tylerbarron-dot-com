// Scoring rules, shared by the drill and the leaderboard's check of posted runs.

import { MAX_MULTIPLIER, MULTIPLIER_EVERY } from './types';

export function multiplier(streak: number): number {
  return Math.min(MAX_MULTIPLIER, 1 + Math.floor(streak / MULTIPLIER_EVERY));
}

/** The most `correct` right answers can score: all in a row. */
export function maxScore(correct: number): number {
  const ramp = MULTIPLIER_EVERY * (MAX_MULTIPLIER - 1);
  let points = 0;
  for (let i = 0; i < Math.min(correct, ramp); i++) points += multiplier(i);
  return points + MAX_MULTIPLIER * Math.max(0, correct - ramp);
}
