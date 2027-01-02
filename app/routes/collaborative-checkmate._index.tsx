import { useState } from 'react';
import { useNavigate } from 'react-router';
import Page from '~/components/page';
import { useOpenGames } from '~/hooks/use-open-games';
import { saveUsername, useUsername } from '~/hooks/use-username';
import { USERNAME_RE, USERNAME_RULE } from '~/utils/username';
import type { LobbyGame } from '~/contracts/collaborative-checkmate';
import type { NewGameOptions } from '~/features/collaborative-checkmate/hooks/use-collaborative-checkmate';
import { GAME_ID_RE } from '~/features/collaborative-checkmate/lib/types';
import { buildMeta } from '~/utils/seo';
import Button from '~/components/button';
import { Checkbox, TextField } from '~/components/field';
import OpenGames from '~/components/open-games';
import RatingField from '~/components/rating-field';
import Segmented from '~/components/segmented';
import UsernameField from '~/components/username-field';

export function meta() {
  return buildMeta({
    title: 'Collaborative Checkmate',
    description: 'Team chess: choose moves with a partner, against another pair or Maia, a human-like chess bot.',
    path: '/collaborative-checkmate',
  });
}

export default function CollaborativeCheckmate() {
  const [gameCode, setGameCode] = useState('');
  const [gameCodeError, setGameCodeError] = useState<string>();
  const savedUsername = useUsername();
  const [typedUsername, setTypedUsername] = useState<string>();
  const [usernameError, setUsernameError] = useState<string>();
  const username = (typedUsername ?? savedUsername).trim();
  const [isPrivate, setIsPrivate] = useState(false);
  const [elo, setElo] = useState(1500);
  const [players, setPlayers] = useState<2 | 4>(2);
  const { games, fetchedAt, failed } = useOpenGames<LobbyGame>('/api/collaborative-checkmate/available');
  const navigate = useNavigate();

  const openGame = (gameId: string, state?: NewGameOptions) => {
    if (!USERNAME_RE.test(username)) {
      setUsernameError(USERNAME_RULE);
      return;
    }
    saveUsername(username);
    void navigate(`/collaborative-checkmate/${gameId}/${username}`, { state });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const code = gameCode.trim().toLowerCase();
    if (!GAME_ID_RE.test(code)) {
      setGameCodeError('Use a game code of up to 32 letters, numbers, - or _.');
      return;
    }
    openGame(code, { isPrivate, elo: players === 2 ? elo : undefined });
  };

  return (
    <Page className="flex flex-col items-center justify-center p-4">
      <div className="mb-8 w-full max-w-xl border-4 border-black bg-white p-8">
        <h1 className="font-neo mb-6 text-center text-2xl font-bold text-black uppercase">Collaborative Checkmate</h1>

        <form onSubmit={handleSubmit} className="space-y-4">
          <UsernameField
            value={typedUsername ?? savedUsername}
            onChange={(value) => {
              setTypedUsername(value);
              setUsernameError(undefined);
            }}
            error={usernameError}
            autoFocus
          />

          <TextField
            label="Game Code"
            id="gameCode"
            value={gameCode}
            onChange={(e) => {
              setGameCode(e.target.value);
              setGameCodeError(undefined);
            }}
            error={gameCodeError}
            placeholder="Enter an existing code to join, or create a new one"
          />

          <div>
            <span className="font-neo mb-1 block text-xs font-bold tracking-wide text-black uppercase">Players</span>
            <Segmented
              label="Players"
              options={[
                { value: 2, label: '2 vs Maia' },
                { value: 4, label: '2 vs 2' },
              ]}
              value={players}
              onChange={setPlayers}
            />
          </div>

          {players === 2 && <RatingField value={elo} onChange={setElo} />}

          <Checkbox label="Private game" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />

          <Button type="submit" variant="primary" size="lg" className="w-full">
            Create/Join Game
          </Button>
        </form>
      </div>

      <OpenGames
        games={games?.map((game) => ({
          id: game.gameId,
          openedAt: game.createdAt,
          detail: game.elo ? `${game.occupiedSeats}/2 players · Maia ${game.elo}` : `${game.occupiedSeats}/4 players`,
        }))}
        fetchedAt={fetchedAt}
        failed={failed}
        onJoin={openGame}
      />

      {/* Game Description Section */}
      <div className="mt-8 w-full max-w-xl border-4 border-black bg-white p-8">
        <div className="mb-6 flex items-center justify-center">
          <h2 className="font-neo text-center text-2xl font-bold text-black uppercase">How to play</h2>
        </div>

        <div>
          <ul className="space-y-2">
            <li className="font-neo text-black">• Two against Maia, a chess bot, or two against two</li>
            <li className="font-neo text-black">• Each teammate picks a move within 15 seconds</li>
            <li className="font-neo text-black">• Stockfish plays the stronger of the two</li>
          </ul>
        </div>
      </div>
    </Page>
  );
}

export { cachedPageHeaders as headers } from '~/utils/cache';
