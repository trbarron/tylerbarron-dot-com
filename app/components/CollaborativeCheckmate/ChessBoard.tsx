import Board from '~/components/Board';
import type { DrawShape } from 'chessground/draw';
import type { ChessboardProps } from '~/components/Chessboard';
import { GamePhase, type GamePhaseType } from '~/utils/collaborativeCheckmate/types';

interface ChessBoardProps {
  fen: string;
  resetKey: string;
  autoShapes: DrawShape[];
  orientation: 'white' | 'black';
  gamePhase: GamePhaseType;
  playerTeam: number | null;
  lockedIn: boolean;
  chessboardEvents: ChessboardProps['events'];
  chessboardDrawable: ChessboardProps['drawable'];
}

export default function ChessBoard({
  fen,
  resetKey,
  autoShapes,
  orientation,
  gamePhase,
  playerTeam,
  lockedIn,
  chessboardEvents,
  chessboardDrawable,
}: ChessBoardProps) {
  return (
    <div className="mb-4">
      <div
        className={`mb-4 p-2 transition-all duration-300 ${
          gamePhase === GamePhase.TEAM1_SELECTION && playerTeam === 1
            ? 'bg-white'
            : gamePhase === GamePhase.TEAM2_SELECTION && playerTeam === 2
              ? 'bg-black'
              : 'bg-transparent'
        }`}
      >
        <div className="relative">
          {/* Turn indicator banner */}
          {(gamePhase === GamePhase.TEAM1_SELECTION && playerTeam === 1) ||
            (gamePhase === GamePhase.TEAM2_SELECTION && playerTeam === 2)}
          <Board
            initialFen={fen}
            resetKey={resetKey}
            autoShapes={autoShapes}
            orientation={orientation}
            viewOnly={
              !(
                (gamePhase === GamePhase.TEAM1_SELECTION && playerTeam === 1) ||
                (gamePhase === GamePhase.TEAM2_SELECTION && playerTeam === 2)
              ) || lockedIn
            }
            movable={
              !!playerTeam &&
              ((gamePhase === GamePhase.TEAM1_SELECTION && playerTeam === 1) ||
                (gamePhase === GamePhase.TEAM2_SELECTION && playerTeam === 2)) &&
              !lockedIn
            }
            events={chessboardEvents}
            drawable={chessboardDrawable}
          />
        </div>
      </div>
    </div>
  );
}
