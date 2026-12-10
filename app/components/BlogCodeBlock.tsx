import { useRef, type ComponentPropsWithoutRef } from 'react';
import { buttonClass } from '~/components/Button';
import { useCopy } from '~/hooks/useCopy';

/**
 * Fenced code block wrapper for MDX posts with a monochrome copy button.
 * Reads textContent from the rendered <pre> so Shiki-highlighted spans copy cleanly.
 */
export default function BlogCodeBlock({ children, className = '', ...props }: ComponentPropsWithoutRef<'pre'>) {
  const preRef = useRef<HTMLPreElement>(null);
  const { state, copy } = useCopy();

  const handleCopy = () => {
    const text = preRef.current?.textContent ?? '';
    if (text) void copy(text.replace(/\n$/, ''));
  };

  return (
    <div className="not-prose relative my-6 border-l-4 border-black bg-neutral-100">
      <pre
        ref={preRef}
        className={`min-h-[60px] overflow-x-auto py-4 pr-24 pl-4 font-mono text-[0.9em] leading-relaxed font-normal text-black [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-inherit ${className}`}
        {...props}
      >
        {children}
      </pre>
      <button
        type="button"
        onClick={handleCopy}
        aria-label="Copy code block"
        className={buttonClass({
          variant: state === 'copied' ? 'primary' : 'secondary',
          size: 'sm',
          className: 'absolute top-2 right-2 px-2.5 text-xs',
        })}
      >
        {state === 'copied' ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}
