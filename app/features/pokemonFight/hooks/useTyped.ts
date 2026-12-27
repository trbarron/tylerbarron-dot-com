import { useEffect, useState } from 'react';

const LETTER_MS = 14;

/** `text`, one letter at a time. Give the component a new `key` for each message. */
export function useTyped(text: string): string {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const now = setTimeout(() => setShown(text.length));
      return () => clearTimeout(now);
    }
    const timer = setInterval(() => setShown((n) => (n < text.length ? n + 1 : n)), LETTER_MS);
    return () => clearInterval(timer);
  }, [text]);
  return text.slice(0, shown);
}
