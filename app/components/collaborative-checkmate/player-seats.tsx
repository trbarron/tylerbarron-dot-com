// design-allow-file: color — a seat's ready dot turns green: game state that has to
// read at a glance, and black wouldn't show on your own (inverted) seat.

import type { PublicGame } from '~/contracts/collaborative-checkmate';
import Button from '~/components/button';
import { SEATS, teamOf, type SeatKey, type Team } from '~/utils/collaborative-checkmate/types';

interface PlayerSeatsProps {
  game: PublicGame;
  connected: boolean;
  onTakeSeat: (seat: SeatKey) => void;
  onReadyUp: () => void;
}

const TEAMS: { team: Team; name: string }[] = [
  { team: 1, name: 'White' },
  { team: 2, name: 'Black' },
];
const ROW = 'flex w-full items-center gap-2 border-2 border-black p-2 text-left';

export default function PlayerSeats({ game, connected, onTakeSeat, onReadyUp }: PlayerSeatsProps) {
  const you = game.yourSeat ? game.seats[game.yourSeat] : null;
  const canSit = connected && !you?.ready && game.phase !== 'cooldown';

  return (
    <>
      <div className="font-neo mb-4 grid gap-4 text-black sm:grid-cols-2">
        {TEAMS.map(({ team, name }) => (
          <section key={team} className="border-2 border-black bg-white p-3">
            <h2 className="m-0 mb-2 p-0 text-lg font-bold uppercase">{name}</h2>
            {team === 2 && game.elo ? (
              <div className={ROW}>
                Maia · <span className="font-mono">{game.elo}</span>
              </div>
            ) : (
              <ul className="m-0 grid list-none gap-2 p-0">
                {SEATS.filter((key) => teamOf(key) === team).map((key) => {
                  const seat = game.seats[key];
                  const isYou = key === game.yourSeat;
                  return (
                    <li key={key} className="m-0 flex">
                      {seat.player ? (
                        <div className={`${ROW} ${isYou ? 'bg-black text-white' : ''}`}>
                          <span
                            className={`size-5 shrink-0 rounded-full border-2 border-black ${seat.ready ? 'bg-green-500' : 'bg-white'}`}
                            role="img"
                            aria-label={seat.ready ? 'Ready' : 'Not ready'}
                          />
                          <span className="min-w-0 break-all">{seat.player}</span>
                          {isYou && <span className="text-xs">(You)</span>}
                        </div>
                      ) : (
                        <button
                          type="button"
                          className={`${ROW} border-dashed enabled:hover:bg-gray-100 disabled:text-gray-600`}
                          disabled={!canSit}
                          onClick={() => onTakeSeat(key)}
                        >
                          {canSit ? `Join ${name}` : 'Open seat'}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ))}
      </div>

      {you && !you.ready && (
        <div className="mb-4 grid">
          <Button variant="primary" onClick={onReadyUp} disabled={!connected}>
            Ready Up
          </Button>
        </div>
      )}
    </>
  );
}
