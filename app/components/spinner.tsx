import type { ReactNode } from 'react';

/** The Interesting Nonsense tile, as one blade of the wheel. */
const BLADE = '62,0 76,0 90,14 90,42 76,42 76,21 62,7';
const BLADES = [135, 180, 225, 270, 315];

/**
 * The site's one spinner: the wheel from the Interesting Nonsense "thinking"
 * overlay, stepping an eighth of a turn on each 16th note at 110 BPM. It takes
 * the text color; size it with `className`.
 */
export default function Spinner({ className = 'size-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 150 150"
      fill="currentColor"
      aria-hidden="true"
      className={`animate-wheel shrink-0 motion-reduce:animate-none ${className}`}
    >
      {BLADES.map((angle) => (
        <polygon key={angle} points={BLADE} transform={`rotate(${angle} 75 75)`} />
      ))}
    </svg>
  );
}

/**
 * The spinner beside what's happening. Center it by giving it the space:
 *
 * @example
 * <Loading className="p-8">Loading map…</Loading>
 */
export function Loading({ children = 'Loading…', className = '' }: { children?: ReactNode; className?: string }) {
  return (
    <div
      role="status"
      className={`font-neo flex items-center justify-center gap-3 text-sm font-bold text-black ${className}`}
    >
      <Spinner />
      <span>{children}</span>
    </div>
  );
}
