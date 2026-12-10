// localStorage utilities for Blunder Watch

import { storageChanged } from '~/hooks/useStoredValue';

export const KEYS = {
  USERNAME: 'blunderWatch:username',
  LAST_RESULT: 'blunderWatch:lastResult', // { date, score, emoji } for "already played" state
  HOW_TO_PLAY_DISMISSED: 'blunderWatch:howToPlayDismissed',
} as const;

export function saveUsername(username: string): void {
  try {
    localStorage.setItem(KEYS.USERNAME, username);
    storageChanged();
  } catch {
    // Ignore storage errors
  }
}

export interface StoredResult {
  date: string;
  score: number;
  blundersCaught: number;
  falsePositives: number;
  resultEmoji: string;
  gameNumber: number;
}

export function saveResult(result: StoredResult): void {
  try {
    localStorage.setItem(KEYS.LAST_RESULT, JSON.stringify(result));
    storageChanged();
  } catch {
    // Ignore storage errors
  }
}

/** Today's stored result (from useStoredValue), or null if none or from another day. */
export function parseResult(raw: string | null, date: string): StoredResult | null {
  if (!raw) return null;
  try {
    const stored: StoredResult = JSON.parse(raw);
    return stored.date === date ? stored : null;
  } catch {
    return null;
  }
}

export function dismissHowToPlay(): void {
  try {
    localStorage.setItem(KEYS.HOW_TO_PLAY_DISMISSED, '1');
    storageChanged();
  } catch {
    // Ignore storage errors
  }
}
