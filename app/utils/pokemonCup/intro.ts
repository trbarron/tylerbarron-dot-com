export const INTRO_SEEN_KEY = 'pokemon-cup:intro-seen';

export const ENCOUNTERS = ['spiral', 'stripes', 'shrink'] as const;
export type Encounter = (typeof ENCOUNTERS)[number];

export interface EncounterStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface PickEncounterOptions {
  search: string;
  reducedMotion: boolean;
  storage: EncounterStore | null;
  random?: () => number;
}

function isEncounter(value: string | null): value is Encounter {
  return value !== null && (ENCOUNTERS as readonly string[]).includes(value);
}

/**
 * Decides which Gen 1 encounter wipe (if any) to show on /pokemon-cup.
 * Plays a random encounter once per browser (stored in localStorage), skips when
 * reduced motion is requested, and allows `?intro=spiral|stripes|shrink|1` for previewing.
 */
export function pickEncounter({
  search,
  reducedMotion,
  storage,
  random = Math.random,
}: PickEncounterOptions): Encounter | null {
  if (reducedMotion) return null;

  const param = new URLSearchParams(search).get('intro');
  if (isEncounter(param)) return param;

  const forced = param === '1' || param === 'random';
  if (!forced) {
    try {
      if (storage?.getItem(INTRO_SEEN_KEY) !== null) return null;
    } catch {
      return null;
    }
  }

  const index = Math.min(ENCOUNTERS.length - 1, Math.floor(random() * ENCOUNTERS.length));
  const choice = ENCOUNTERS[Math.max(0, index)];

  if (!forced) {
    try {
      storage?.setItem(INTRO_SEEN_KEY, choice);
    } catch {
      // Ignore storage write errors (e.g. private browsing quota); still show the intro once.
    }
  }
  return choice;
}
