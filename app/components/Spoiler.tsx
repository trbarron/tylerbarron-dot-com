import { useState, type KeyboardEvent, type ReactNode } from 'react';

/**
 * Uses a <span> (not <button>) so the bar wraps inline with surrounding prose.
 * In MDX, keep tags on the same line as surrounding text; standalone lines wrap
 * children in a <p>, which is invalid inside a <span>.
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
