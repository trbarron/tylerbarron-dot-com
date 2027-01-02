import Board from '~/components/board';
import { ModeIndicator } from './mode-indicator';
import type { GameMode } from '~/utils/chesser-guesser/types';

interface GameBoardProps {
  mode: GameMode;
  fen: string;
  isReviewMode: boolean;
}

export default function GameBoard({ mode, fen, isReviewMode }: GameBoardProps) {
  // The board is seen from the side to move.
  const orientation = fen.split(' ')[1] === 'w' ? 'white' : 'black';
  return (
    <>
      <div className="mb-4 flex items-stretch gap-2">
        <div className="flex-grow">
          <ModeIndicator mode={mode} />
        </div>
        <div
          className={`flex items-center justify-center border-2 border-black px-3 py-1 md:px-4 md:py-2 ${
            orientation === 'white' ? 'bg-white text-black' : 'bg-black text-white'
          }`}
        >
          <span className="font-neo text-xs font-bold whitespace-nowrap uppercase md:text-sm">
            {orientation === 'white' ? 'White' : 'Black'} to move
          </span>
        </div>
      </div>

      <Board key={fen} initialFen={fen} movable={false} allowDrawing={!isReviewMode} orientation={orientation} />
    </>
  );
}
