import { useState } from 'react';
import { useNavigate } from 'react-router';
import Footer from '~/components/Footer';
import { Navbar } from '~/components/Navbar';
import { useOpenGames } from '~/hooks/useOpenGames';
import { saveUsername, useUsername } from '~/hooks/useUsername';
import { USERNAME_RE, USERNAME_RULE } from '~/utils/username';
import type { LobbyGame } from '~/contracts/collaborativeCheckmate';
import { GAME_ID_RE } from '~/utils/collaborativeCheckmate/types';
import { buildMeta } from '~/utils/seo';
import Button from '~/components/Button';
import { Checkbox, TextField } from '~/components/Field';
import OpenGames from '~/components/OpenGames';
import UsernameField from '~/components/UsernameField';

export function meta() {
  return buildMeta({
    title: 'Collaborative Checkmate',
    description: 'Real-time team chess: pair up with a partner and coordinate moves against another duo.',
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
  const { games, fetchedAt, failed } = useOpenGames<LobbyGame>('/api/collaborativeCheckmate/available');
  const navigate = useNavigate();

  const openGame = (gameId: string, state?: { isPrivate: boolean }) => {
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
    openGame(code, { isPrivate });
  };

  return (
    <div className="relative z-10 flex min-h-screen flex-col">
      <Navbar />
      <main className="flex flex-grow flex-col items-center justify-center p-4">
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

            <Checkbox label="Private game" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />

            <Button type="submit" variant="primary" size="lg" className="w-full">
              Create/Join Game
            </Button>
          </form>
        </div>

        <OpenGames
          games={games?.map((game) => ({
            id: game.game_id,
            openedAt: game.created_time,
            detail: `${game.occupied_seats}/4 players`,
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
              <li className="font-neo text-black">• Two teams of two</li>
              <li className="font-neo text-black">• Each teammate picks a move within 15 seconds</li>
              <li className="font-neo text-black">• The chess engine plays the stronger of the two</li>
              <li className="font-neo text-black">• The other team then has 15 seconds to reply</li>
            </ul>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

export { cachedPageHeaders as headers } from '~/utils/cache';
