// localStorage can be blocked or full, and what's in it can be old or edited by
// hand. Reads answer null and writes answer false rather than throw.

const listeners = new Set<() => void>();

/** Calls back when any entry changes, in this tab or another. Returns the unsubscribe. */
export function onStorageChange(callback: () => void): () => void {
  listeners.add(callback);
  // Fires only for writes from other tabs.
  window.addEventListener('storage', callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener('storage', callback);
  };
}

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Save an entry, or remove it with null. False when the browser refused. */
export function writeStorage(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    return false;
  }
  for (const listener of listeners) listener();
  return true;
}

/** The stored JSON, or null when there is none or it doesn't parse. Its shape is the caller's to check. */
export function parseJson(raw: string | null): unknown {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export const writeJson = (key: string, value: unknown) => writeStorage(key, JSON.stringify(value));
