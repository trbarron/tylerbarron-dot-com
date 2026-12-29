import { useCallback, useState } from 'react';
import { usePolling } from './usePolling';

interface DailyStandings<Entry> {
  leaderboard: Entry[];
  userRank: Entry | null;
  totalPlayers: number;
}

/**
 * A daily game's standings, refreshed every minute. The last ones stay up while
 * the next load, and if it fails. Changing `refreshKey` fetches again now.
 */
export function useDailyLeaderboard<Entry>(
  endpoint: string,
  { date, username, refreshKey = '' }: { date: string; username: string; refreshKey?: string },
) {
  const [standings, setStandings] = useState<DailyStandings<Entry>>();
  const [failed, setFailed] = useState(false);

  const load = useCallback(
    async (signal: AbortSignal) => {
      try {
        const params = new URLSearchParams({ date, limit: '50', t: String(Date.now()) });
        if (username) params.set('username', username);
        const res = await fetch(`${endpoint}?${params}`, { signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = await res.json();
        if (signal.aborted) return;
        setStandings(body);
        setFailed(false);
      } catch {
        if (!signal.aborted) setFailed(true);
      }
    },
    [endpoint, date, username],
  );
  usePolling(load, 60_000, { restartKey: `${date}|${username}|${refreshKey}` });

  return { standings, failed };
}
