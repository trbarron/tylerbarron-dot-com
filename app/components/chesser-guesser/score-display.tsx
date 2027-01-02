import Button from '~/components/button';
import Panel from '~/components/panel';
import { useCopy } from '~/hooks/use-copy';
import { trackEvent } from '~/utils/analytics';
import { formatEval } from '~/utils/chess/evaluation';
import type { Round } from '~/utils/chesser-guesser/rounds';

interface ScoreDisplayProps {
  /** This mode's rounds, newest first. */
  rounds: Round[];
  lastRound: Round | null;
  /** Daily puzzles finished so far: the one just scored is this number. */
  completedPuzzles: number;
  /** Which of `rounds` is being reviewed; null while playing. */
  reviewIndex: number | null;
  onReview: (index: number | null) => void;
}

// Two decimals: the game is scored on the gap to the hundredth of a pawn.
const pawns = (centipawns: number) => formatEval(centipawns, { decimals: 2 });

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between border-b-2 border-black/5 pb-1">
      <div className="text-[10px] font-extrabold tracking-wider text-black uppercase opacity-60">{label}</div>
      <div className="text-lg leading-none font-black tracking-tighter">{value}</div>
    </div>
  );
}

/** The last guess against the engine's eval, or an earlier one in review. */
export default function ScoreDisplay({
  rounds,
  lastRound,
  completedPuzzles,
  reviewIndex,
  onReview,
}: ScoreDisplayProps) {
  const { state: copyState, copy } = useCopy();
  const round = reviewIndex === null ? lastRound : rounds[reviewIndex];
  if (!round) return null;

  let title = 'Last Round';
  if (reviewIndex !== null) title = `Puzzle #${rounds.length - reviewIndex} of ${rounds.length}`;
  else if (round.mode === 'daily') title = `Puzzle #${completedPuzzles} Complete`;

  const copyFen = async () => {
    // Fallback: show the FEN so it can be copied by hand.
    if (!(await copy(round.fen))) alert(`Could not copy. FEN: ${round.fen}`);
  };

  const startReview = () => {
    trackEvent('review_opened', { game: 'chesser_guesser', mode: round.mode });
    onReview(0);
  };

  return (
    <Panel title={title} dark className="w-full">
      <div className="font-neo space-y-4 bg-white p-4 text-black">
        {reviewIndex !== null && (
          <div className="flex gap-2">
            <Button
              size="sm"
              className="flex-1"
              onClick={() => onReview(reviewIndex + 1)}
              disabled={reviewIndex === rounds.length - 1}
              aria-label="Older puzzle"
            >
              ←
            </Button>
            <Button
              size="sm"
              className="flex-1"
              onClick={() => onReview(reviewIndex - 1)}
              disabled={reviewIndex === 0}
              aria-label="Newer puzzle"
            >
              →
            </Button>
          </div>
        )}

        <div className="space-y-3">
          <Stat label="Your Guess" value={pawns(round.guess)} />
          <Stat label="Actual" value={pawns(round.eval)} />
        </div>

        <div className="border-t-4 border-black pt-2">
          <div className="text-[10px] font-extrabold tracking-widest text-black uppercase opacity-60">Difference</div>
          <div className="text-3xl leading-tight font-black tracking-tighter text-black">
            {(Math.abs(round.eval - round.guess) / 100).toFixed(2)}
          </div>
        </div>

        {reviewIndex !== null ? (
          <div className="space-y-2 pt-2">
            <Button size="sm" className="w-full" onClick={() => void copyFen()}>
              {copyState === 'copied' ? 'FEN COPIED' : 'COPY FEN'}
            </Button>
            <Button variant="primary" size="sm" className="w-full" onClick={() => onReview(null)}>
              EXIT REVIEW
            </Button>
          </div>
        ) : (
          <Button size="sm" className="mt-2 w-full" onClick={startReview}>
            VIEW ALL
          </Button>
        )}
      </div>
    </Panel>
  );
}
