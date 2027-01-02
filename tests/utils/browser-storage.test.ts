import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveUsername } from '~/hooks/use-username';
import { onStorageChange, parseJson, readStorage, writeJson, writeStorage } from '~/utils/browser-storage';
import { OLD_USERNAME_KEYS, USERNAME_KEY } from '~/utils/username';

const oldKey = Object.values(OLD_USERNAME_KEYS)[0];
let store: Map<string, string>;
let full: boolean;

beforeEach(() => {
  store = new Map();
  full = false;
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new Error('QuotaExceededError');
      store.set(k, v);
    },
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('browser storage', () => {
  it('saves, reads and removes an entry, telling readers each time', () => {
    const changed = vi.fn();
    const stop = onStorageChange(changed);
    expect(writeJson('k', { a: 1 })).toBe(true);
    expect(parseJson(readStorage('k'))).toEqual({ a: 1 });
    expect(writeStorage('k', null)).toBe(true);
    expect(readStorage('k')).toBeNull();
    expect(changed).toHaveBeenCalledTimes(2);

    window.dispatchEvent(new Event('storage'));
    expect(changed).toHaveBeenCalledTimes(3);

    stop();
    writeStorage('k', 'x');
    window.dispatchEvent(new Event('storage'));
    expect(changed).toHaveBeenCalledTimes(3);
  });

  it('answers null and false when the browser blocks storage', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(readStorage('k')).toBeNull();
    expect(writeStorage('k', 'v')).toBe(false);
  });

  it('reads damaged JSON as nothing', () => {
    expect(parseJson('{oops')).toBeNull();
    expect(parseJson('')).toBeNull();
    expect(parseJson(null)).toBeNull();
  });
});

describe('saving a username', () => {
  it('replaces the name a game kept for itself', () => {
    store.set(oldKey, 'old');
    saveUsername('new');
    expect([...store]).toEqual([[USERNAME_KEY, 'new']]);
  });

  it('keeps the old name when the new one cannot be saved', () => {
    store.set(oldKey, 'old');
    full = true;
    saveUsername('new');
    expect(store.get(oldKey)).toBe('old');
  });
});
