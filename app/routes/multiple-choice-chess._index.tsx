import { useEffect, useEffectEvent, useRef, useState, useCallback } from 'react';
import { useNavigate } from 'react-router';
import Page from '~/components/page';
import Button from '~/components/button';
import { useOpenGames } from '~/hooks/use-open-games';
import type { AvailableGame } from '~/contracts/multiple-choice-chess';
import { buildMeta } from '~/utils/seo';
import Notice from '~/components/notice';
import OpenGames from '~/components/open-games';
import { errorMessage, request } from '~/utils/request';
import { saveSeat, type Seat } from '~/features/multiple-choice-chess/lib/seat';

export function meta() {
  return buildMeta({
    title: 'Multiple Choice Chess',
    description: 'Chess where every turn is a multiple-choice question — pick the best of a few candidate moves.',
    path: '/multiple-choice-chess',
  });
}

/**
 * Join the game named in ?join= once, on arrival. Not a loader: that would
 * let link previews take seats.
 */
function useJoinFromLink(join: (code: string) => void) {
  const onJoin = useEffectEvent(join);
  // React's development mode runs effects twice, and the second join would find the seat taken.
  const joined = useRef(false);
  useEffect(() => {
    const joinCode = new URLSearchParams(window.location.search).get('join');
    if (!joinCode || joined.current) return;
    joined.current = true;
    onJoin(joinCode);
  }, []);
}

export default function MultipleChoiceChessLobby() {
  const navigate = useNavigate();
  const { games, fetchedAt, failed } = useOpenGames<AvailableGame>('/api/multiple-choice-chess/available');
  const [isJoining, setIsJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const createGame = async () => {
    setIsJoining(true);
    setError(null);
    try {
      const data = await request<Seat>('/api/multiple-choice-chess/create', {
        method: 'POST',
        failed: 'Failed to create game',
      });
      saveSeat(data);
      await navigate(`/multiple-choice-chess/${data.gameId}`);
    } catch (err) {
      setError(errorMessage(err));
      setIsJoining(false);
    }
  };

  const joinByCode = useCallback(
    async (code: string) => {
      const trimmed = code.trim().toLowerCase();
      if (!trimmed) return;
      setIsJoining(true);
      setError(null);
      try {
        const data = await request<Seat>('/api/multiple-choice-chess/join', {
          body: { gameId: trimmed },
          failed: 'Failed to join game',
        });
        saveSeat(data);
        await navigate(`/multiple-choice-chess/${data.gameId}`);
      } catch (err) {
        setError(errorMessage(err));
        setIsJoining(false);
      }
    },
    [navigate],
  );

  useJoinFromLink((code) => void joinByCode(code));

  return (
    <Page className="flex flex-col items-center justify-center p-4">
      {/* Hero card */}
      <div className="mb-6 w-full max-w-xl border-4 border-black bg-white">
        <div className="border-b-4 border-black bg-black px-8 py-6 text-white">
          <h1 className="font-neo text-3xl leading-none font-extrabold tracking-tight uppercase md:text-4xl">
            Multiple
            <br />
            Choice Chess
          </h1>
        </div>

        <div className="p-8">
          <p className="font-neo mb-3 text-black">
            Pick from four engine moves each turn — the 1st, 2nd, 4th, and 6th best, shuffled. No time controls.
          </p>

          <details className="group mb-6">
            <summary className="font-neo cursor-pointer text-sm font-bold tracking-wide text-gray-600 uppercase hover:text-black">
              <span className="group-open:hidden">How scoring works ↓</span>
              <span className="hidden group-open:inline">Hide ↑</span>
            </summary>
            <div className="font-neo mt-3 space-y-2 border-2 border-black bg-gray-50 p-3 text-sm text-black">
              <ul className="ml-5 list-disc space-y-1 text-gray-700">
                <li>
                  <span className="font-bold text-black">#1</span> — best move (4 points)
                </li>
                <li>
                  <span className="font-bold text-black">#2</span> — second best (3 points)
                </li>
                <li>
                  <span className="font-bold text-black">#4</span> — fourth best (2 points)
                </li>
                <li>
                  <span className="font-bold text-black">#6</span> — sixth best (1 point)
                </li>
              </ul>
              <p className="text-gray-700">
                Accuracy is your share of the points available. It doesn't affect who wins.
              </p>
            </div>
          </details>

          {error && <Notice className="mb-4">{error}</Notice>}

          <Button variant="primary" size="lg" className="w-full" onClick={createGame} disabled={isJoining}>
            {isJoining ? 'Starting…' : 'Create New Game'}
          </Button>
        </div>
      </div>

      <OpenGames
        games={games?.map((game) => ({ id: game.gameId, openedAt: game.createdAt }))}
        fetchedAt={fetchedAt}
        failed={failed}
        disabled={isJoining}
        onJoin={(id) => void joinByCode(id)}
      />
    </Page>
  );
}

export { cachedPageHeaders as headers } from '~/utils/cache';
