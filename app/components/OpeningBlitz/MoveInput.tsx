import { useCallback, useId, useRef, useState } from 'react';
import Button from '~/components/Button';
import { useFlash } from '~/hooks/useFlash';
import { parseSanInput } from '~/utils/openingBlitz/sanInput';

interface MoveInputProps {
  /** The position the typed move is played in. */
  fen: string;
  /** Whether a move can be played now; Enter does nothing otherwise and the text stays. */
  accepting: boolean;
  onMove: (uci: string, san: string) => void;
}

/**
 * Type Notation mode's move box: SAN in, Enter to play, Escape to clear. It
 * keeps the focus for the whole run. A typo ("Nff3") isn't a move, so it costs
 * nothing: the box shakes and the text is selected to type over.
 */
export default function MoveInput({ fen, accepting, onMove }: MoveInputProps) {
  const [text, setText] = useState('');
  const [illegal, setIllegal] = useState<{ count: number; text: string } | null>(null);
  const shaking = useFlash(illegal?.count ?? null, 300);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const id = useId();
  // Focused when it appears, so the first move can be typed straight away.
  const attach = useCallback((el: HTMLInputElement | null) => {
    inputRef.current = el;
    el?.focus({ preventScroll: true });
  }, []);

  const submit = () => {
    inputRef.current?.focus();
    if (!accepting) return;
    const result = parseSanInput(fen, text);
    if (result.ok) {
      setText('');
      setIllegal(null);
      onMove(result.uci, result.san);
    } else if (result.reason === 'illegal') {
      setIllegal((prev) => ({ count: (prev?.count ?? 0) + 1, text }));
      inputRef.current?.select();
    }
  };

  const showIllegal = illegal !== null && illegal.text === text;

  return (
    <form
      className="space-y-1"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label htmlFor={id} className="font-neo block text-xs font-bold tracking-wide uppercase">
        Move
      </label>
      <div className="flex gap-2">
        <input
          ref={attach}
          id={id}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setText('');
          }}
          className={`min-w-0 flex-1 font-mono ${shaking ? 'motion-safe:animate-shake' : ''}`}
          placeholder="e4, Nf3, O-O"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="send"
          aria-invalid={showIllegal}
        />
        <Button type="submit" variant="primary" size="sm" onMouseDown={(e) => e.preventDefault()}>
          Play
        </Button>
      </div>
      <p className="font-neo min-h-5 text-sm font-bold" aria-live="polite">
        {showIllegal ? 'Illegal move' : ''}
      </p>
    </form>
  );
}
