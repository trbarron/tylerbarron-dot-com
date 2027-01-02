// Book Club links carry private room context, and old Multiple Choice Chess
// links a player's id. Analytics reports the page's address, so it stays off both.
const PRIVATE = /^\/(book-club(\/|$)|multiple-choice-chess\/[^/]+\/[^/])/i;

/** React Router also accepts case variants and encoded path segments. */
export function isPrivatePath(path: string): boolean {
  try {
    return PRIVATE.test(decodeURIComponent(path));
  } catch {
    return false;
  }
}
