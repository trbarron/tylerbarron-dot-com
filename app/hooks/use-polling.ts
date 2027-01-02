import { useEffect, useRef } from 'react';

interface PollingOptions {
  /** Keep polling while the tab is hidden (a game seat that should stay held). Default: pause, and poll again on return. */
  whileHidden?: boolean;
  /** Poll again at once, and restart the interval, when this changes (e.g. the inputs to the request). */
  restartKey?: string | number;
}

/**
 * Call `poll` now and then every `intervalMs` (null stops). Each call finishes
 * before the next is scheduled, so a slow response never stacks requests.
 * On restart or cleanup, the previous signal is aborted. Pass it to fetch and
 * ignore results from aborted polls before writing state.
 * Errors are the caller's to handle; a throw just waits for the next tick.
 */
export function usePolling(
  poll: (signal: AbortSignal) => unknown,
  intervalMs: number | null,
  { whileHidden = false, restartKey }: PollingOptions = {},
) {
  const pollRef = useRef(poll);
  useEffect(() => {
    pollRef.current = poll;
  });

  useEffect(() => {
    if (intervalMs === null) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    const controller = new AbortController();
    const { signal } = controller;

    const tick = async () => {
      if (signal.aborted || running) return;
      clearTimeout(timer);
      if (!whileHidden && document.hidden) return;
      running = true;
      try {
        await pollRef.current(signal);
      } catch {
        // Next tick tries again.
      } finally {
        running = false;
      }
      if (!signal.aborted) timer = setTimeout(tick, intervalMs);
    };

    const onVisibility = () => {
      if (!document.hidden) void tick();
    };

    void tick();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [intervalMs, whileHidden, restartKey]);
}
