import { useCallback, useMemo, useState } from 'react';
import { usePolling } from '~/hooks/usePolling';
import { useStoredValue } from '~/hooks/useStoredValue';
import { fetchStandings, parsePlayer, PLAYER_KEY } from '~/utils/openingBlitz/leaderboard';
import type { Standings } from '~/utils/openingBlitz/types';

/** This browser's player, and the shared leaderboard (refreshed every minute, or on `refresh`). */
export function useLeaderboard() {
  const playerRaw = useStoredValue(PLAYER_KEY);
  const player = useMemo(() => parsePlayer(playerRaw), [playerRaw]);
  const [standings, setStandings] = useState<Standings | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    try {
      setStandings(await fetchStandings(player?.username ?? null));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [player?.username]);
  usePolling(load, 60_000, { restartKey: `${player?.username ?? ''}|${version}` });

  return { player, standings, failed, refresh: () => setVersion((v) => v + 1) };
}
