import { OLD_USERNAME_KEYS, USERNAME_KEY, pickUsername } from '~/utils/username';
import { storageChanged, useStoredValue } from './useStoredValue';

/** This browser's username, shared by every game. Empty until one is saved (and on the server). */
export function useUsername(game?: keyof typeof OLD_USERNAME_KEYS): string {
  const shared = useStoredValue(USERNAME_KEY);
  const chesserGuesser = useStoredValue(OLD_USERNAME_KEYS.chesserGuesser);
  const blunderWatch = useStoredValue(OLD_USERNAME_KEYS.blunderWatch);
  const own = game ? { chesserGuesser, blunderWatch }[game] : null;
  return pickUsername(own, shared, [chesserGuesser, blunderWatch]);
}

/** Use this name in every game from now on, replacing any a game kept for itself. */
export function saveUsername(username: string): void {
  try {
    localStorage.setItem(USERNAME_KEY, username);
    for (const key of Object.values(OLD_USERNAME_KEYS)) localStorage.removeItem(key);
  } catch {
    // Blocked storage: the game asks again next time.
  }
  storageChanged();
}
