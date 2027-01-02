import { parseJson, writeJson, writeStorage } from '~/utils/browser-storage';

export const KEYS = {
  LAST_RESULT: 'blunderWatch:lastResult',
  HOW_TO_PLAY_DISMISSED: 'blunderWatch:howToPlayDismissed',
} as const;

interface StoredResult {
  date: string;
  score: number;
  blundersCaught: number;
  falsePositives: number;
  resultEmoji: string;
  gameNumber: number;
}

export const saveResult = (result: StoredResult) => writeJson(KEYS.LAST_RESULT, result);

export function parseResult(raw: string | null, date: string): StoredResult | null {
  const stored = parseJson(raw) as StoredResult | null;
  return stored?.date === date ? stored : null;
}

export const dismissHowToPlay = () => writeStorage(KEYS.HOW_TO_PLAY_DISMISSED, '1');
