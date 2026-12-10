import { useEffect, useEffectEvent } from 'react';

interface WindowEventOptions {
  /** Listen only while true (e.g. while a dialog is open). */
  enabled?: boolean;
  /** Listen on `document` instead of `window`. */
  target?: 'window' | 'document';
}

/**
 * Listen to a window (or document) event. The handler always sees the
 * latest props and state, so it can be an inline function.
 */
export function useWindowEvent<K extends keyof WindowEventMap>(
  type: K,
  handler: (event: WindowEventMap[K]) => void,
  { enabled = true, target = 'window' }: WindowEventOptions = {},
) {
  const onEvent = useEffectEvent(handler);
  useEffect(() => {
    if (!enabled) return;
    const node = target === 'document' ? document : window;
    const listener = (event: Event) => onEvent(event as WindowEventMap[K]);
    node.addEventListener(type, listener);
    return () => node.removeEventListener(type, listener);
  }, [type, enabled, target]);
}
