import { useEffect, useEffectEvent } from 'react';

interface WindowEventOptions {
  enabled?: boolean;
  target?: 'window' | 'document';
}

/** Handler sees latest props/state via useEffectEvent, so inline functions are safe. */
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
