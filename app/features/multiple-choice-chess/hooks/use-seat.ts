import { useState, useSyncExternalStore } from 'react';
import { onStorageChange } from '~/utils/browser-storage';
import { errorMessage, request } from '~/utils/request';
import { findPlayerId, saveSeat, type Seat } from '../lib/seat';

/** This browser's side in a game, and a way to take the open one. */
export function useSeat(gameId: string) {
  // Undefined in the server render and during hydration, which can't know; null when not playing.
  const playerId = useSyncExternalStore<string | null | undefined>(
    onStorageChange,
    () => findPlayerId(gameId),
    () => undefined,
  );
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const join = async () => {
    setJoining(true);
    setJoinError(null);
    try {
      saveSeat(
        await request<Seat>('/api/multiple-choice-chess/join', { body: { gameId }, failed: 'Failed to join game' }),
      );
    } catch (err) {
      setJoinError(errorMessage(err));
    } finally {
      setJoining(false);
    }
  };

  return { playerId, joining, joinError, join };
}
