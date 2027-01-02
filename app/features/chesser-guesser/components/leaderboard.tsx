import DailyLeaderboard from '~/components/daily-leaderboard';

interface LeaderboardProps {
  username: string;
  date: string;
  refreshKey?: string;
}

export default function Leaderboard(props: LeaderboardProps) {
  return (
    <DailyLeaderboard
      endpoint="/api/chesser-guesser/leaderboard"
      note="Score: total gap from Stockfish’s evals, in centipawns. Lowest wins."
      {...props}
    />
  );
}
