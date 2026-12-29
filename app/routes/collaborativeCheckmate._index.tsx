import { useState } from 'react';
import { useNavigate } from 'react-router';
import Footer from '~/components/Footer';
import { Navbar } from '~/components/Navbar';
import { usePolling } from '~/hooks/usePolling';
import { saveUsername, useUsername } from '~/hooks/useUsername';
import { USERNAME_RE, USERNAME_RULE } from '~/utils/username';
import { GAME_ID_RE } from '~/utils/collaborativeCheckmate/types';
import { buildMeta } from '~/utils/seo';
import Button from '~/components/Button';
import { Checkbox, TextField } from '~/components/Field';
import Notice from '~/components/Notice';
import Spinner from '~/components/Spinner';
import UsernameField from '~/components/UsernameField';

export function meta() {
  return buildMeta({
    title: 'Collaborative Checkmate',
    description: 'Real-time team chess: pair up with a partner and coordinate moves against another duo.',
    path: '/collaborative-checkmate',
  });
}

interface Game {
  game_id: string;
  occupied_seats: number;
  created_time: number;
}

export default function CollaborativeCheckmate() {
  const [gameCode, setGameCode] = useState('');
  const savedUsername = useUsername();
  const [typedUsername, setTypedUsername] = useState<string>();
  const [usernameError, setUsernameError] = useState<string>();
  const username = (typedUsername ?? savedUsername).trim();
  const [isPrivate, setIsPrivate] = useState(false);
  const [availableGames, setAvailableGames] = useState<Game[]>([]);
  /** When the list was fetched: ages are shown as of then, and update with each poll. */
  const [fetchedAt, setFetchedAt] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  usePolling(async () => {
    try {
      setIsLoading(true);
      const response = await fetch('/api/collaborativeCheckmate/available');
      if (!response.ok) throw new Error(`Server responded with ${response.status}`);
      const data = await response.json();
      setAvailableGames(data.games || []);
      setFetchedAt(Date.now());
      setError(null);
    } catch (err) {
      console.error('Failed to fetch available games:', err);
      setError('Could not load available games. Try again later.');
    } finally {
      setIsLoading(false);
    }
  }, 5000);

  // Format the time difference
  const formatTimeSince = (timestampMs: number) => {
    const diffSeconds = Math.max(0, Math.floor((fetchedAt - timestampMs) / 1000));

    if (diffSeconds < 60) {
      return `${diffSeconds} seconds ago`;
    } else if (diffSeconds < 3600) {
      return `${Math.floor(diffSeconds / 60)} minutes ago`;
    } else {
      return `${Math.floor(diffSeconds / 3600)} hours ago`;
    }
  };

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
      setError('Use a game code of up to 32 letters, numbers, - or _.');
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
              onChange={(e) => setGameCode(e.target.value)}
              placeholder="Enter an existing code to join, or create a new one"
            />

            <Checkbox label="Private game" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />

            <Button type="submit" variant="primary" size="lg" className="w-full">
              Create/Join Game
            </Button>
          </form>
        </div>

        {/* Available Games Section */}
        <div className="w-full max-w-xl border-4 border-black bg-white p-8">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-neo text-center text-xl font-bold text-black uppercase">Available Games</h2>
            {isLoading && <Spinner className="size-4" />}
          </div>

          {error && <Notice className="mb-4">{error}</Notice>}

          {availableGames.length === 0 && !isLoading && (
            <div className="font-neo py-8 text-center text-gray-500">No open games yet</div>
          )}

          {availableGames.length > 0 && (
            <div className="space-y-3">
              {availableGames.map((game) => (
                <div
                  key={game.game_id}
                  className="cursor-pointer border-2 border-black p-4 transition-colors hover:bg-gray-100"
                  onClick={() => openGame(game.game_id)}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-neo font-medium text-black">Game: {game.game_id}</h3>
                      <p className="font-neo text-sm text-gray-600">
                        Players: {game.occupied_seats}/4 • Created: {formatTimeSince(game.created_time)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        openGame(game.game_id);
                      }}
                    >
                      Join
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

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
