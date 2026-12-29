import type { DailyGameState } from './types';
import { storageChanged } from '~/hooks/useStoredValue';

export const STORAGE_KEYS = {
  DAILY_STATE: 'chesserGuesser:dailyState',
  ENDLESS_COUNT: 'chesserGuesser:endlessCount',
  MAX_STREAK: 'chesserGuesser:maxStreak',
} as const;

export function saveDailyState(state: DailyGameState): void {
  try {
    localStorage.setItem(STORAGE_KEYS.DAILY_STATE, JSON.stringify(state));
    storageChanged();
  } catch (e) {
    console.warn('Failed to save daily state:', e);
  }
}

/** Leaves stale days in storage; the first guess of the new day replaces them. */
export function parseDailyState(stored: string | null, today: string): DailyGameState | null {
  if (!stored) return null;
  try {
    const state: DailyGameState = JSON.parse(stored);
    return state.date === today ? state : null;
  } catch {
    return null;
  }
}

export function incrementEndlessCount(): void {
  try {
    const current = parseInt(localStorage.getItem(STORAGE_KEYS.ENDLESS_COUNT) || '0', 10);
    localStorage.setItem(STORAGE_KEYS.ENDLESS_COUNT, (current + 1).toString());
    storageChanged();
  } catch (e) {
    console.warn('Failed to increment endless count:', e);
  }
}

export function saveMaxStreak(streak: number): void {
  try {
    localStorage.setItem(STORAGE_KEYS.MAX_STREAK, streak.toString());
    storageChanged();
  } catch (e) {
    console.warn('Failed to save max streak:', e);
  }
}
