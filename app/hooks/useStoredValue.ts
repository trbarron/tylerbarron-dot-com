import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();

/** Tell every useStoredValue reader that this tab just wrote localStorage. */
export function storageChanged() {
  for (const listener of listeners) listener();
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  // Writes from other tabs.
  window.addEventListener('storage', onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('storage', onChange);
  };
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * A localStorage entry as render input, instead of copying it into state in
 * an effect. null in the server render and during hydration, then the stored
 * string. Writers call storageChanged() so readers re-render.
 */
export function useStoredValue(key: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
}
