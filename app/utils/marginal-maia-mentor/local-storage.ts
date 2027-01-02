// Per-browser conveniences for Marginal Maia Mentor: the edit tokens for decks this
// browser built, the last form values, and completions the server hasn't
// confirmed yet. Drill progress itself lives on the server (progress.ts), so
// every device shares it. All of this is optional — every read tolerates
// missing or blocked storage.

import { parseJson, readStorage, writeJson, writeStorage } from '~/utils/browser-storage';
import type { AnalysisSettings, GameSource } from './types';

const TOKENS_KEY = 'maiaDrills:editTokens';
const FORM_KEY = 'maiaDrills:form';
const PENDING_PREFIX = 'maiaDrills:pending:';
/** Where progress lived before it moved to the server: card id → { last: 'correct' | 'wrong', … }. */
const LEGACY_PROGRESS_PREFIX = 'maiaDrills:progress:';

function read<T>(key: string, fallback: T): T {
  return (parseJson(readStorage(key)) as T | null) ?? fallback;
}

export function loadEditToken(deckId: string): string | null {
  return read<Record<string, string>>(TOKENS_KEY, {})[deckId] ?? null;
}

export function saveEditToken(deckId: string, token: string) {
  writeJson(TOKENS_KEY, { ...read<Record<string, string>>(TOKENS_KEY, {}), [deckId]: token });
}

interface SavedForm {
  source: GameSource;
  username: string;
  maxGames: number;
  excludeBullet: boolean;
  settings: AnalysisSettings;
}

export function loadForm(): Partial<SavedForm> {
  return read<Partial<SavedForm>>(FORM_KEY, {});
}

export function saveForm(form: SavedForm) {
  writeJson(FORM_KEY, form);
}

/**
 * Cards completed in this browser that the server hasn't confirmed: answers
 * given offline, plus, once, the cards this browser had solved back when
 * progress was kept here. Sending them is idempotent, so a repeat is harmless.
 */
export function loadPending(deckId: string): string[] {
  const pending = read<string[]>(PENDING_PREFIX + deckId, []);
  const legacy = read<Record<string, { last?: string }>>(LEGACY_PROGRESS_PREFIX + deckId, {});
  const solved = Object.keys(legacy).filter((id) => legacy[id]?.last === 'correct');
  return [...new Set([...pending, ...solved])];
}

/** Replaces the queue and clears any legacy local progress (now stored on the server). */
export function savePending(deckId: string, ids: string[]) {
  writeStorage(LEGACY_PROGRESS_PREFIX + deckId, null);
  if (ids.length) writeJson(PENDING_PREFIX + deckId, ids);
  else writeStorage(PENDING_PREFIX + deckId, null);
}
