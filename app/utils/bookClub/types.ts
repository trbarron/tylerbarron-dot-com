export const RETENTION_SECONDS = 30 * 24 * 60 * 60;
// What the API sends is the contract's: app/contracts/bookClub.ts.
import type { Ballot, PollView } from '~/contracts/bookClub';

export type { Ballot, PollView };
export type Book = PollView['books'][number];
/** Accept the original single-downvote payload from already-open browser tabs. */
export function normalizeBallot(value: unknown): Ballot | null {
  if (!value || typeof value !== 'object') return null;
  const b = value as Record<string, unknown>;
  const down = typeof b.down === 'string' ? [b.down] : b.down;
  if (
    !Array.isArray(b.up) ||
    !Array.isArray(down) ||
    b.up.length > 30 ||
    down.length > 30 ||
    ![...b.up, ...down].every((id) => typeof id === 'string')
  )
    return null;
  return { up: b.up, down };
}

/** React Router also accepts case variants and encoded path segments. */
export function isBookClubPath(path: string): boolean {
  try {
    return /^\/book-club(?:\/|$)/i.test(decodeURIComponent(path));
  } catch {
    return false;
  }
}
