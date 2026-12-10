// The browser's Book Club session for one vote: the host's token or this
// voter's token, kept in localStorage.

const claimed = new Map<string, string | null>();

const randomToken = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * This browser's token for a vote, claimed once per page load. A host link's
 * token comes from the URL fragment, is saved, and is removed from the address
 * bar; a voter without one gets a new random token. Returns '' for a host page
 * opened without its link, and null when browser storage is blocked.
 */
export function claimSession(id: string, host: boolean): string | null {
  const key = `bookClub:${host ? 'host' : 'voter'}:${id}`;
  const known = claimed.get(key);
  if (known !== undefined) return known;
  let token: string | null;
  try {
    const fromLink = host ? new URLSearchParams(window.location.hash.slice(1)).get('host') : null;
    token = fromLink || localStorage.getItem(key) || (host ? '' : randomToken());
    if (token) localStorage.setItem(key, token);
    if (fromLink) window.history.replaceState(null, '', window.location.pathname);
  } catch {
    token = null;
  }
  claimed.set(key, token);
  return token;
}
