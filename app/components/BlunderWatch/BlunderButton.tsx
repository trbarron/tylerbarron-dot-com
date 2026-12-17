// The primary input during playback — large fixed button on mobile, Space key on desktop.

import { useFlash } from '~/hooks/useFlash';

type FeedbackState = 'idle' | 'correct' | 'false_positive';

interface BlunderButtonProps {
  onFlag: () => void;
  disabled: boolean;
  lastFlagResult: 'correct' | 'false_positive' | null;
  isPreGame?: boolean;
  /** Duration in ms for the current move — drives the countdown bar */
  moveTimeMs?: number;
  /** Changes each move so the countdown bar resets */
  moveKey?: number;
  /** Whether it's currently White's move (even ply) — only show timer + active state on White moves */
  isWhiteMove?: boolean;
  /** Whether playback is in fast-forward mode (cutscene) */
  isFastForward?: boolean;
}

function TimerBar({ durationMs, moveKey }: { durationMs: number; moveKey: number }) {
  // A new key per move remounts the bar, which restarts the animation from full.
  return (
    <div className="absolute right-0 bottom-0 left-0 h-1.5">
      <div
        key={`${moveKey}-${durationMs}`}
        className="animate-drain h-full bg-black opacity-30"
        // eslint-disable-next-line react/forbid-dom-props -- the duration changes per move
        style={{ animationDuration: `${durationMs}ms` }}
      />
    </div>
  );
}

export function BlunderButton({
  onFlag,
  disabled,
  lastFlagResult,
  isPreGame = false,
  moveTimeMs,
  moveKey = 0,
  isWhiteMove = true,
  isFastForward = false,
}: BlunderButtonProps) {
  // Flash feedback when a flag result comes in; it clears on the next move.
  const feedback: FeedbackState = useFlash(lastFlagResult, 600) ?? 'idle';

  // During Black's move, fast-forward, or pre-first-move pause, disable the button
  // with muted styling instead of showing a blank active/hoverable rectangle.
  const isInactive = !isPreGame && (!isWhiteMove || isFastForward);
  const isDisabled = !isPreGame && (disabled || isInactive);

  const bgClass = isPreGame
    ? 'bg-black border-black text-white hover:bg-white hover:text-black'
    : feedback === 'correct'
      ? 'bg-black border-black text-white'
      : feedback === 'false_positive'
        ? 'bg-gray-200 border-black text-black'
        : isDisabled
          ? 'bg-gray-200 border-gray-200 text-gray-700 cursor-not-allowed'
          : 'bg-black border-black text-white hover:bg-white hover:text-black active:scale-[0.98]';

  const buttonText = isPreGame
    ? 'START GAME'
    : feedback === 'correct'
      ? 'BLUNDER!'
      : feedback === 'false_positive'
        ? 'NOT A BLUNDER'
        : disabled
          ? 'ALREADY FLAGGED'
          : 'BLUNDER';

  const showTimer = !isPreGame && !isDisabled && moveTimeMs != null && moveTimeMs > 0;

  return (
    <>
      {/* Desktop inline button */}
      <button
        type="button"
        onClick={() => !isDisabled && onFlag()}
        disabled={isDisabled}
        className={`font-neo relative mt-4 hidden w-full overflow-hidden border-4 px-6 py-5 text-xl font-black tracking-tighter uppercase transition-transform duration-100 md:block ${bgClass} `}
        aria-label={isPreGame ? 'Start the game' : 'Flag this move as a blunder'}
      >
        {buttonText}
        {showTimer && <TimerBar durationMs={moveTimeMs} moveKey={moveKey} />}
      </button>

      {/* Mobile: inline button (not fixed) to avoid overlap/scroll issues */}
      <button
        type="button"
        onClick={() => !isDisabled && onFlag()}
        disabled={isDisabled}
        className={`font-neo relative mt-4 min-h-[4rem] w-full overflow-hidden border-4 px-6 text-xl font-black tracking-tighter uppercase transition-transform duration-100 md:hidden ${bgClass} `}
        aria-label={isPreGame ? 'Start the game' : 'Flag this move as a blunder'}
      >
        {buttonText}
        {showTimer && <TimerBar durationMs={moveTimeMs} moveKey={moveKey} />}
      </button>
    </>
  );
}
