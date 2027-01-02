import DailyLeaderboard from '~/components/daily-leaderboard';
import type { LeaderboardEntry } from '../lib/types';

export default function Leaderboard(props: { username: string; date: string; refreshKey?: string }) {
  return (
    <DailyLeaderboard<LeaderboardEntry>
      endpoint="/api/blunder-watch/leaderboard"
      note="✓ blunders caught · ✗ false positives"
      detail={(entry) => `${entry.blundersCaught}✓ ${entry.falsePositives}✗`}
      {...props}
    />
  );
}
