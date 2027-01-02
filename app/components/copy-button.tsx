import Button, { type ButtonProps } from '~/components/button';
import { useCopy } from '~/hooks/use-copy';

interface CopyButtonProps extends Omit<ButtonProps, 'onClick'> {
  /** A function is read on click, for text the server can't know. */
  text: string | (() => string);
}

/**
 * Copies text and says so for a moment.
 *
 * @example
 * <CopyButton size="sm" text={link}>Copy link</CopyButton>
 */
export default function CopyButton({ text, children, ...button }: CopyButtonProps) {
  const { state, copy } = useCopy();
  return (
    <Button {...button} onClick={() => void copy(typeof text === 'string' ? text : text())}>
      <span aria-live="polite">{state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : children}</span>
    </Button>
  );
}
