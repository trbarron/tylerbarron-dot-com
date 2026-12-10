import { useCallback, useSyncExternalStore } from 'react';

// One shared reading of the clock. Every ticking component updates it and
// re-renders, so components never disagree about "now" within a render.
let latest = 0;

const read = () => {
  if (!latest) latest = Date.now();
  return latest;
};

const noSubscription = () => () => {};

/**
 * The current time, updated every `intervalMs` (null: not ticking, e.g. while
 * a timer isn't on screen). The server and the hydrating render use
 * `serverValue`, so the HTML matches; the clock takes over after hydration.
 */
export function useNow(intervalMs: number | null, serverValue = 0): number {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (intervalMs === null) return () => {};
      // Catch up on subscribing: the shared reading may be from long ago.
      latest = Date.now();
      const id = setInterval(() => {
        latest = Date.now();
        notify();
      }, intervalMs);
      return () => clearInterval(id);
    },
    [intervalMs],
  );
  return useSyncExternalStore(subscribe, read, () => serverValue);
}

/** False on the server and during hydration, true after: for output that only the browser can produce. */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}
