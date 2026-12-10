import { formatEval } from '~/utils/chess/evaluation';
import type { GameMode } from '~/utils/chesserGuesser/types';
import Button from '~/components/Button';
import Panel from '~/components/Panel';

interface PuzzleHistory {
  fen: string;
  eval: number;
  guess: number;
  timestamp: number;
  mode: GameMode;
}

interface ScoreDisplayProps {
  gameMode: GameMode;
  isReviewMode: boolean;
  lastEval: number;
  lastSlider: number;
  lastDailyScore?: number;
  /** Daily puzzles finished so far: the one just scored is this number. */
  completedPuzzles: number;
  displayPuzzleNumber: number;
  totalCount: number;
  displayLimit: number;
  reviewPuzzle: PuzzleHistory | null;
  reviewPuzzleIndex: number;
  filteredHistory: PuzzleHistory[];
  copyFeedback: boolean;
  onNavigateReview: (direction: 'prev' | 'next', history: PuzzleHistory[]) => void;
  onCopyFEN: (fen: string) => void;
  onToggleReview: () => void;
}

export default function ScoreDisplay({
  gameMode,
  isReviewMode,
  lastEval,
  lastSlider,
  lastDailyScore,
  completedPuzzles,
  displayPuzzleNumber,
  totalCount,
  displayLimit,
  reviewPuzzle,
  reviewPuzzleIndex,
  filteredHistory,
  copyFeedback,
  onNavigateReview,
  onCopyFEN,
  onToggleReview,
}: ScoreDisplayProps) {
  const shouldShow = lastEval !== 0 || lastSlider !== 0 || (isReviewMode && reviewPuzzle);

  if (!shouldShow) return null;

  const getHeaderText = () => {
    if (isReviewMode) {
      return `Puzzle #${displayPuzzleNumber} of ${totalCount}`;
    }
    if (gameMode === 'daily' && lastDailyScore !== undefined) {
      return `Puzzle #${completedPuzzles} Complete`;
    }
    return 'Last Round';
  };

  // Two decimals: the game is scored on the gap to the hundredth of a pawn.
  const yourGuess = formatEval(isReviewMode && reviewPuzzle ? reviewPuzzle.guess : Math.round(lastSlider * 100), {
    decimals: 2,
  });

  const actualEval = formatEval(isReviewMode && reviewPuzzle ? reviewPuzzle.eval : Math.round(lastEval * 100), {
    decimals: 2,
  });

  const difference =
    isReviewMode && reviewPuzzle
      ? Math.abs((reviewPuzzle.eval - reviewPuzzle.guess) / 100).toFixed(2)
      : Math.abs(lastEval - lastSlider).toFixed(2);

  return (
    <Panel title={getHeaderText()} dark className="w-full">
      {/* Content */}
      <div className="font-neo space-y-4 bg-white p-4 text-black">
        {/* Navigation buttons in review mode */}
        {isReviewMode && reviewPuzzle && (
          <div className="flex gap-2">
            <Button
              size="sm"
              className="flex-1"
              onClick={() => onNavigateReview('next', filteredHistory)}
              disabled={reviewPuzzleIndex === filteredHistory.length - 1}
              aria-label="Older puzzle"
            >
              ←
            </Button>
            <Button
              size="sm"
              className="flex-1"
              onClick={() => onNavigateReview('prev', filteredHistory)}
              disabled={reviewPuzzleIndex === 0}
              aria-label="Newer puzzle"
            >
              →
            </Button>
          </div>
        )}

        {/* Stats - shown in both modes */}
        <div className="space-y-3">
          <div className="flex items-baseline justify-between border-b-2 border-black/5 pb-1">
            <div className="text-[10px] font-extrabold tracking-wider text-black uppercase opacity-60">Your Guess</div>
            <div className="text-lg leading-none font-black tracking-tighter">{yourGuess}</div>
          </div>
          <div className="flex items-baseline justify-between border-b-2 border-black/5 pb-1">
            <div className="text-[10px] font-extrabold tracking-wider text-black uppercase opacity-60">Actual</div>
            <div className="text-lg leading-none font-black tracking-tighter">{actualEval}</div>
          </div>
        </div>

        {/* Difference */}
        <div className="border-t-4 border-black pt-2">
          <div className="text-[10px] font-extrabold tracking-widest text-black uppercase opacity-60">Difference</div>
          <div className="text-3xl leading-tight font-black tracking-tighter text-black">{difference}</div>
        </div>

        {/* Showing count indicator in review mode */}
        {isReviewMode && totalCount > displayLimit && (
          <div className="text-center text-[10px] font-bold text-black uppercase opacity-40">
            (Showing last {displayLimit} of {totalCount})
          </div>
        )}

        {/* Copy FEN and Exit Review buttons in review mode */}
        {isReviewMode && reviewPuzzle && (
          <div className="space-y-2 pt-2">
            <Button size="sm" className="w-full" onClick={() => onCopyFEN(reviewPuzzle.fen)}>
              {copyFeedback ? 'FEN COPIED' : 'COPY FEN'}
            </Button>
            <Button variant="primary" size="sm" className="w-full" onClick={onToggleReview}>
              EXIT REVIEW
            </Button>
          </div>
        )}

        {/* View All button in normal mode */}
        {totalCount > 0 && !isReviewMode && (
          <Button size="sm" className="mt-2 w-full" onClick={onToggleReview}>
            VIEW ALL
          </Button>
        )}
      </div>
    </Panel>
  );
}
