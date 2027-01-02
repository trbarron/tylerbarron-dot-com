import { useEffect, useState } from 'react';

/**
 * `trigger` for `ms` after it changes to a truthy value, then null: for brief
 * feedback (a flash of color, "Correct!") that follows an event. A new value,
 * or the same value again after a falsy one, starts a new flash.
 */
export function useFlash<T>(trigger: T | null | undefined, ms: number): T | null {
  const [shown, setShown] = useState(trigger);
  const [expired, setExpired] = useState(false);
  // Adjusting state while rendering, when the input changed, is React's
  // recommended alternative to resetting it in an effect.
  if (trigger !== shown) {
    setShown(trigger);
    setExpired(false);
  }

  useEffect(() => {
    if (!trigger) return;
    const id = setTimeout(() => setExpired(true), ms);
    return () => clearTimeout(id);
  }, [trigger, ms]);

  return trigger && !expired ? trigger : null;
}
