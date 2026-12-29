import { useState } from 'react';
import { usePolling } from './usePolling';

/**
 * A multiplayer game's joinable games, refreshed every 5 seconds. The last ones
 * stay up while the next load, and if it fails.
 */
export function useOpenGames<Game>(endpoint: string) {
  const [lobby, setLobby] = useState<{ games: Game[]; fetchedAt: number }>();
  const [failed, setFailed] = useState(false);

  usePolling(async (signal) => {
    try {
      const res = await fetch(endpoint, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { games } = await res.json();
      if (signal.aborted) return;
      setLobby({ games, fetchedAt: Date.now() });
      setFailed(false);
    } catch {
      if (!signal.aborted) setFailed(true);
    }
  }, 5000);

  return { ...lobby, failed };
}
