import { useState, type KeyboardEvent, type ReactNode } from 'react';

/**
 * Inline spoiler for posts. The text sits under a black bar until a click,
 * tap, Enter or Space shows it, and then it stays shown. A span rather than a
 * button, so the bar wraps with the sentence instead of breaking into a box.
 * In MDX, keep the tags on the same line as the text around them. On lines of
 * their own, MDX wraps the children in a paragraph, which can't go in a span.
 */
export default function Spoiler({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false);
  if (shown) return <span>{children}</span>;

  const show = () => setShown(true);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    show();
  };
  return (
    <span
      role="button"
      tabIndex={0}
      aria-label="Show spoiler"
      onClick={show}
      onKeyDown={onKeyDown}
      className="cursor-pointer bg-black box-decoration-clone px-1 text-transparent select-none **:text-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
    >
      {children}
    </span>
  );
}
