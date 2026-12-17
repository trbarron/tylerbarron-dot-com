import type { CandidateMove } from '~/utils/multipleChoiceChess/moveParser';
import SanText from './SanText';

interface MoveChoicesProps {
  moves: CandidateMove[];
  pickedUci: string | null; // null = not yet picked
  onPick: (move: CandidateMove) => void;
  onHover?: (uci: string | null) => void;
  disabled: boolean;
}

export default function MoveChoices({ moves, pickedUci, onPick, onHover, disabled }: MoveChoicesProps) {
  const hasPicked = pickedUci !== null;

  return (
    <div className="grid grid-cols-2 gap-3">
      {moves.map((move) => {
        const isPicked = move.uci === pickedUci;

        return (
          <button
            type="button"
            key={move.uci}
            onClick={() => !disabled && !hasPicked && onPick(move)}
            onMouseEnter={() => !hasPicked && onHover?.(move.uci)}
            onMouseLeave={() => !hasPicked && onHover?.(null)}
            onTouchStart={() => !hasPicked && onHover?.(move.uci)}
            onTouchEnd={() => !hasPicked && onHover?.(null)}
            onTouchCancel={() => !hasPicked && onHover?.(null)}
            disabled={disabled || hasPicked}
            className={[
              'font-neo touch-manipulation border-4 border-black px-4 py-5 font-extrabold tracking-wide uppercase transition-colors',
              isPicked
                ? 'bg-black text-white'
                : hasPicked
                  ? 'border-gray-300 bg-white text-gray-400'
                  : 'bg-white text-black hover:bg-black hover:text-white active:bg-black active:text-white',
            ].join(' ')}
          >
            <span className="text-2xl leading-none">
              <SanText san={move.san} captureClassName="text-base align-middle" />
            </span>
          </button>
        );
      })}
    </div>
  );
}
