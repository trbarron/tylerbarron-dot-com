import type { DailyGameState } from './types';
import { storageChanged } from '~/hooks/useStoredValue';

export const STORAGE_KEYS = {
  DAILY_STATE: 'chesserGuesser:dailyState',
  USERNAME: 'chesserGuesser:username',
  ENDLESS_PROMPT: 'chesserGuesser:endlessPrompt',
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

export function saveUsername(username: string): void {
  try {
    localStorage.setItem(STORAGE_KEYS.USERNAME, username);
    storageChanged();
  } catch (e) {
    console.warn('Failed to save username:', e);
  }
}

export function incrementEndlessCount(): number {
  try {
    const current = parseInt(localStorage.getItem(STORAGE_KEYS.ENDLESS_COUNT) || '0', 10);
    const newCount = current + 1;
    localStorage.setItem(STORAGE_KEYS.ENDLESS_COUNT, newCount.toString());
    storageChanged();
    return newCount;
  } catch (e) {
    console.warn('Failed to increment endless count:', e);
    return 0;
  }
}

function getEndlessCount(): number {
  try {
    return parseInt(localStorage.getItem(STORAGE_KEYS.ENDLESS_COUNT) || '0', 10);
  } catch (e) {
    console.warn('Failed to get endless count:', e);
    return 0;
  }
}

const ENDLESS_PROMPT_AFTER = 4;

/** True once per browser, when enough endless games have been played to suggest the daily. */
export function shouldShowEndlessPrompt(): boolean {
  try {
    if (getEndlessCount() < ENDLESS_PROMPT_AFTER) return false;
    const stored = localStorage.getItem(STORAGE_KEYS.ENDLESS_PROMPT);
    if (stored && JSON.parse(stored).hasShown) return false;
    localStorage.setItem(STORAGE_KEYS.ENDLESS_PROMPT, JSON.stringify({ hasShown: true }));
    return true;
  } catch (e) {
    console.warn('Failed to check endless prompt:', e);
    return false;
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
