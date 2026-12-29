import type { DailyGameState, EndlessModePrompt } from './types';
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

export function getEndlessCount(): number {
  try {
    return parseInt(localStorage.getItem(STORAGE_KEYS.ENDLESS_COUNT) || '0', 10);
  } catch (e) {
    console.warn('Failed to get endless count:', e);
    return 0;
  }
}

export function resetEndlessCount(): void {
  try {
    localStorage.setItem(STORAGE_KEYS.ENDLESS_COUNT, '0');
    storageChanged();
  } catch (e) {
    console.warn('Failed to reset endless count:', e);
  }
}

export function shouldShowEndlessPrompt(): boolean {
  try {
    const count = getEndlessCount();
    const promptData = localStorage.getItem(STORAGE_KEYS.ENDLESS_PROMPT);

    const THRESHOLD = 4;

    if (!promptData) {
      const data: EndlessModePrompt = {
        show: false,
        hasShown: false,
        gamesPlayed: count,
        threshold: THRESHOLD,
      };

      if (count >= THRESHOLD) {
        data.show = true;
        data.hasShown = true;
        localStorage.setItem(STORAGE_KEYS.ENDLESS_PROMPT, JSON.stringify(data));
        return true;
      }

      localStorage.setItem(STORAGE_KEYS.ENDLESS_PROMPT, JSON.stringify(data));
      return false;
    }

    const data: EndlessModePrompt = JSON.parse(promptData);

    data.gamesPlayed = count;

    if (count >= THRESHOLD && !data.hasShown) {
      data.show = true;
      data.hasShown = true;
      localStorage.setItem(STORAGE_KEYS.ENDLESS_PROMPT, JSON.stringify(data));
      return true;
    }

    localStorage.setItem(STORAGE_KEYS.ENDLESS_PROMPT, JSON.stringify(data));
    return false;
  } catch (e) {
    console.warn('Failed to check endless prompt:', e);
    return false;
  }
}

export function dismissEndlessPrompt(): void {
  try {
    const promptData = localStorage.getItem(STORAGE_KEYS.ENDLESS_PROMPT);
    if (promptData) {
      const data: EndlessModePrompt = JSON.parse(promptData);
      data.show = false;
      localStorage.setItem(STORAGE_KEYS.ENDLESS_PROMPT, JSON.stringify(data));
    }
  } catch (e) {
    console.warn('Failed to dismiss endless prompt:', e);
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

export function clearAllData(): void {
  try {
    Object.values(STORAGE_KEYS).forEach((key) => {
      localStorage.removeItem(key);
    });
    storageChanged();
  } catch (e) {
    console.warn('Failed to clear all data:', e);
  }
}
