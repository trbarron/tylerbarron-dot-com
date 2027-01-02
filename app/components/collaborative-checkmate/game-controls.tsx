import Timer from '~/components/timer';
import type { PublicGame } from '~/contracts/collaborative-checkmate';
import Button from '~/components/button';
import { seatsIn, selectionPhase, teamOf } from '~/utils/collaborative-checkmate/types';

interface GameControlsProps {
  game: PublicGame | null;
  connected: boolean;
  onLockInMove: () => void;
}

function statusText(game: PublicGame): string {
  const { phase, result, yourSeat, seats } = game;
  if (phase === 'setup') {
    return seatsIn(game).every((s) => seats[s].player) ? 'Ready up to start' : 'Waiting for players';
  }
  const black = game.elo ? 'Maia' : 'Black';
  if (result) {
    if (result.reason === 'checkmate') return `Checkmate. ${result.winner === 'white' ? 'White' : black} wins`;
    return result.reason === 'stalemate' ? 'Stalemate' : 'Draw';
  }
  const team = phase.startsWith('team1') ? 1 : 2;
  if (team === 2 && game.elo) return 'Maia is thinking…';
  const name = team === 1 ? 'White' : black;
  if (phase !== selectionPhase(team)) return `Choosing ${name}’s move…`;
  if (!yourSeat || teamOf(yourSeat) !== team) return `${name} to move`;
  return seats[yourSeat].lockedIn ? 'Move locked in' : 'Your move';
}

export default function GameControls({ game, connected, onLockInMove }: GameControlsProps) {
  const you = game?.yourSeat && game.phase !== 'setup' && game.phase !== 'cooldown' ? game.seats[game.yourSeat] : null;
  return (
    <>
      <div className="font-neo mb-2 border-2 border-black bg-white p-4 text-center font-bold text-black">
        <div role="status" aria-label="Game status">
          {game ? statusText(game) : 'Joining…'}
        </div>
        {game?.deadline && (
          // As of the latest response; the Timer counts down from there and resyncs on the next poll.
          <Timer key={game.deadline} timeRemaining={Math.max(0, (game.deadline - game.serverNow) / 1000)} />
        )}
      </div>

      {you && (
        <div className="mb-4 grid">
          <Button
            variant="primary"
            onClick={onLockInMove}
            disabled={!connected || !game?.yourSelection || you.lockedIn}
          >
            Lock In Move
          </Button>
        </div>
      )}
    </>
  );
}
