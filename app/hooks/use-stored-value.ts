import { useSyncExternalStore } from 'react';
import { onStorageChange, readStorage } from '~/utils/browser-storage';

/**
 * A localStorage entry as render input, instead of copying it into state in
 * an effect. null in the server render and during hydration, then the stored
 * string. Write with `writeStorage`, so readers re-render.
 */
export function useStoredValue(key: string): string | null {
  return useSyncExternalStore(
    onStorageChange,
    () => readStorage(key),
    () => null,
  );
}
