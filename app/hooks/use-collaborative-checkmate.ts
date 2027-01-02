import { useCallback, useEffect, useRef, useState } from 'react';
import { usePolling } from '~/hooks/use-polling';
import { errorMessage, request, RequestError } from '~/utils/request';
import { POLL_MS, type PlayerAction, type PublicGame } from '~/utils/collaborative-checkmate/types';

const API = '/api/collaborative-checkmate';

/** Chosen in the lobby. They apply only when the game code is new. */
export interface NewGameOptions {
  isPrivate?: boolean;
  /** Two players against Maia at this rating; four players without it. */
  elo?: number;
}

interface LocalError {
  at: number;
  message: string;
}

/**
 * Polls while hidden so the seat stays held, and ignores out-of-order responses
 * by only applying the highest sequence number.
 */
export function useCollaborativeCheckmate(gameId: string, playerId: string, { isPrivate, elo }: NewGameOptions) {
  const [game, setGame] = useState<PublicGame | null>(null);
  const [connected, setConnected] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [errors, setErrors] = useState<LocalError[]>([]);
  /** Local time minus server time, from the latest response; turns the server's deadline into a countdown. */
  const [clockOffset, setClockOffset] = useState(0);
  const sent = useRef(0);
  const applied = useRef(0);

  const addError = useCallback((message: string) => setErrors((e) => [...e, { at: Date.now(), message }]), []);

  /** Send a request that answers with the game, and show it unless a later request's answer already is. */
  const update = useCallback(async (answer: () => Promise<PublicGame>) => {
    const seq = ++sent.current;
    const state = await answer();
    if (seq < applied.current) return;
    applied.current = seq;
    setGame(state);
    setClockOffset(Date.now() - state.serverNow);
  }, []);

  const [joined, setJoined] = useState(false);
  useEffect(() => {
    let cancelled = false;
    update(() =>
      request<PublicGame>(`${API}/join`, {
        body: { gameId, playerId, isPrivate, elo },
        failed: 'Could not join the game.',
      }),
    )
      .then(() => !cancelled && setJoined(true))
      .catch((err) => !cancelled && addError(errorMessage(err)));
    return () => {
      cancelled = true;
    };
  }, [gameId, playerId, isPrivate, elo, update, addError]);

  usePolling(
    async () => {
      try {
        const query = new URLSearchParams({ gameId, playerId });
        await update(() => request<PublicGame>(`${API}/state?${query}`));
        setConnected(true);
        setNotFound(false);
      } catch (err) {
        setConnected(false);
        if (err instanceof RequestError && err.status > 0) setNotFound(err.status === 404);
      }
    },
    joined ? POLL_MS : null,
    { whileHidden: true },
  );

  const send = useCallback(
    async (action: PlayerAction) => {
      try {
        await update(async () => {
          // A refused action still answers with the game, and says why.
          const { game: state, error } = await request<{ game: PublicGame; error?: string }>(`${API}/action`, {
            body: { gameId, playerId, action },
          });
          if (error) addError(error);
          return state;
        });
      } catch (err) {
        addError(errorMessage(err));
      }
    },
    [gameId, playerId, update, addError],
  );

  return { game, connected, notFound, errors, clockOffset, send };
}
