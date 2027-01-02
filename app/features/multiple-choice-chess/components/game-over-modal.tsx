import type { MoveHistoryEntry } from '../lib/types';
import { accuracy, pointsForRank } from '../lib/scoring';
import RankBadge from './rank-badge';
import Button from '~/components/button';
import Dialog from '~/components/dialog';

interface GameOverModalProps {
  result: 'white' | 'black' | 'draw';
  reason: string;
  /** Null when watching: White's side is then shown first. */
  myColor: 'white' | 'black' | null;
  whiteRank1: number;
  whiteRank2: number;
  whiteRank4: number;
  whiteRank6: number;
  blackRank1: number;
  blackRank2: number;
  blackRank4: number;
  blackRank6: number;
  moveHistory: MoveHistoryEntry[];
  onPlayAgain: () => void;
  onReview: () => void;
  onClose: () => void;
}

const REASON_LABELS: Record<string, string> = {
  checkmate: 'Checkmate',
  stalemate: 'Stalemate',
  resignation: 'Resignation',
  abandonment: 'Opponent left',
  insufficient_material: 'Insufficient material',
  repetition: 'Threefold repetition',
  fifty_moves: 'Fifty-move rule',
};

function StatRow({ rank, count }: { rank: number; count: number }) {
  return (
    <div className="flex items-center gap-2 text-sm text-gray-700">
      <RankBadge rank={rank} />
      <span className="font-bold text-black">{count}</span>
    </div>
  );
}

export default function GameOverModal({
  result,
  reason,
  myColor,
  whiteRank1,
  whiteRank2,
  whiteRank4,
  whiteRank6,
  blackRank1,
  blackRank2,
  blackRank4,
  blackRank6,
  moveHistory,
  onPlayAgain,
  onReview,
  onClose,
}: GameOverModalProps) {
  const whiteRanks = { rank1: whiteRank1, rank2: whiteRank2, rank4: whiteRank4, rank6: whiteRank6 };
  const blackRanks = { rank1: blackRank1, rank2: blackRank2, rank4: blackRank4, rank6: blackRank6 };
  const [myRanks, oppRanks] = myColor === 'black' ? [blackRanks, whiteRanks] : [whiteRanks, blackRanks];

  // Accuracy is computed from ranked moves only; fallback (rank 0) moves
  // are excluded by construction since they aren't in any rank counter.
  const computeAccuracy = (r: { rank1: number; rank2: number; rank4: number; rank6: number }) => {
    const moves = r.rank1 + r.rank2 + r.rank4 + r.rank6;
    const score =
      r.rank1 * pointsForRank(1) + r.rank2 * pointsForRank(2) + r.rank4 * pointsForRank(4) + r.rank6 * pointsForRank(6);
    return accuracy(score, moves);
  };

  const myAccuracy = computeAccuracy(myRanks);
  const oppAccuracy = computeAccuracy(oppRanks);

  const headline =
    result === 'draw'
      ? 'Draw'
      : myColor === null
        ? `${result === 'white' ? 'White' : 'Black'} wins`
        : result === myColor
          ? 'You win!'
          : 'You lose';

  return (
    <Dialog open onClose={onClose} title={headline} subtitle={REASON_LABELS[reason] ?? reason}>
      <div className="px-5 pt-3 pb-1 text-center text-[10px] tracking-wide text-gray-500 uppercase">
        #1 best engine pick · #6 worst
      </div>

      <div className="grid grid-cols-2 divide-x-4 divide-black">
        <div className="p-5">
          <div className="text-xs font-bold text-gray-500 uppercase">{myColor ? `You (${myColor})` : 'White'}</div>
          <div className="mt-1 text-2xl leading-none font-extrabold text-black">{myAccuracy}%</div>
          <div className="text-[10px] tracking-wide text-gray-400 uppercase">accuracy</div>
          <div className="mt-3 space-y-1">
            <StatRow rank={1} count={myRanks.rank1} />
            <StatRow rank={2} count={myRanks.rank2} />
            <StatRow rank={4} count={myRanks.rank4} />
            <StatRow rank={6} count={myRanks.rank6} />
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-bold text-gray-500 uppercase">
            {myColor ? `Opponent (${myColor === 'white' ? 'black' : 'white'})` : 'Black'}
          </div>
          <div className="mt-1 text-2xl leading-none font-extrabold text-black">{oppAccuracy}%</div>
          <div className="text-[10px] tracking-wide text-gray-400 uppercase">accuracy</div>
          <div className="mt-3 space-y-1">
            <StatRow rank={1} count={oppRanks.rank1} />
            <StatRow rank={2} count={oppRanks.rank2} />
            <StatRow rank={4} count={oppRanks.rank4} />
            <StatRow rank={6} count={oppRanks.rank6} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 border-t-4 border-black p-4">
        {moveHistory.length > 0 ? (
          <Button className="w-full" onClick={onReview}>
            Review Game →
          </Button>
        ) : (
          <div />
        )}
        <Button variant="primary" className="w-full" onClick={onPlayAgain}>
          {myColor ? 'Play Again' : 'New Game'}
        </Button>
      </div>
    </Dialog>
  );
}
