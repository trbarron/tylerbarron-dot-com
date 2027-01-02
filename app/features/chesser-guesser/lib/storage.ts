import type { DailyGameState } from './types';
import { parseJson, readStorage, writeJson, writeStorage } from '~/utils/browser-storage';

export const STORAGE_KEYS = {
  DAILY_STATE: 'chesserGuesser:dailyState',
  ENDLESS_COUNT: 'chesserGuesser:endlessCount',
  MAX_STREAK: 'chesserGuesser:maxStreak',
} as const;

export const saveDailyState = (state: DailyGameState) => writeJson(STORAGE_KEYS.DAILY_STATE, state);

/** Leaves stale days in storage; the first guess of the new day replaces them. */
export function parseDailyState(stored: string | null, today: string): DailyGameState | null {
  const state = parseJson(stored) as DailyGameState | null;
  return state?.date === today ? state : null;
}

export function incrementEndlessCount(): void {
  const current = parseInt(readStorage(STORAGE_KEYS.ENDLESS_COUNT) || '0', 10);
  writeStorage(STORAGE_KEYS.ENDLESS_COUNT, String(current + 1));
}

export const saveMaxStreak = (streak: number) => writeStorage(STORAGE_KEYS.MAX_STREAK, String(streak));
