import { OLD_USERNAME_KEYS, USERNAME_KEY, pickUsername } from '~/utils/username';
import { writeStorage } from '~/utils/browser-storage';
import { useStoredValue } from './use-stored-value';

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
  // With storage blocked, the game asks again next time.
  if (!writeStorage(USERNAME_KEY, username)) return;
  for (const key of Object.values(OLD_USERNAME_KEYS)) writeStorage(key, null);
}
