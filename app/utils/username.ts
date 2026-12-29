/** The one username rule, for every game that asks for a name. */
export const USERNAME_RE = /^[A-Za-z0-9_]{1,20}$/;
export const USERNAME_MAX = 20;
export const USERNAME_RULE = 'Use 1–20 letters, numbers or underscores.';

export const USERNAME_KEY = 'username';
/** Where each daily game kept its own name before they shared one. */
export const OLD_USERNAME_KEYS = {
  chesserGuesser: 'chesserGuesser:username',
  blunderWatch: 'blunderWatch:username',
} as const;

/**
 * The name to play as: this game's own from before names were shared, so
 * nobody is renamed, then the shared one, then the other game's.
 */
export function pickUsername(own: string | null, shared: string | null, others: (string | null)[]): string {
  return [own, shared, ...others].find((name) => name && USERNAME_RE.test(name)) ?? '';
}
