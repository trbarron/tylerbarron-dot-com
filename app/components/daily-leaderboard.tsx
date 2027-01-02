import type { ReactNode } from 'react';
import Leaderboard, { type LeaderboardRow } from '~/components/leaderboard';
import { useDailyLeaderboard } from '~/hooks/use-daily-leaderboard';

interface DailyLeaderboardProps<Entry> {
  endpoint: string;
  date: string;
  username: string;
  note: ReactNode;
  detail?: (entry: Entry) => ReactNode;
  /** Changing it fetches again now, rather than at the next poll (e.g. once the player finishes). */
  refreshKey?: string;
}

/** One day's standings in a game where everyone plays the same puzzle. */
export default function DailyLeaderboard<Entry extends LeaderboardRow>({
  endpoint,
  date,
  username,
  note,
  detail,
  refreshKey,
}: DailyLeaderboardProps<Entry>) {
  const { standings, failed } = useDailyLeaderboard<Entry>(endpoint, { date, username, refreshKey });
  const toRow = (entry: Entry): LeaderboardRow => ({ ...entry, detail: detail?.(entry) });
  const players = standings?.totalPlayers ?? 0;
  return (
    <Leaderboard
      title="Today’s Leaderboard"
      aside={
        players > 0 && (
          <span className="shrink-0 text-xs font-bold">
            {players} {players === 1 ? 'player' : 'players'}
          </span>
        )
      }
      note={note}
      rows={standings?.leaderboard.map(toRow)}
      you={standings?.userRank && toRow(standings.userRank)}
      username={username}
      failed={failed}
      empty="No scores yet today"
    />
  );
}
