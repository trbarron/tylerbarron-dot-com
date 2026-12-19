// GET /api/blunderWatch/leaderboard?date=YYYY-MM-DD&limit=50&username=player123

import type { LoaderFunctionArgs } from 'react-router';
import { leaderboard as leaderboardEndpoint, type LeaderboardEntry } from '~/contracts/blunderWatch';
import { parseQuery, reply } from '~/utils/contract.server';
import { getRedisClient } from '~/utils/redis.server';

function getTodayDateString(): string {
  return new Date().toISOString().split('T')[0];
}

export async function loader({ request }: LoaderFunctionArgs) {
  const query = parseQuery(leaderboardEndpoint.query, request);
  if (!query.ok) return reply(leaderboardEndpoint, 400, { error: query.error });
  const date = query.data.date ?? getTodayDateString();
  const limit = query.data.limit ?? 50;
  const usernameParam = query.data.username;

  try {
    const redis = getRedisClient();
    const leaderboardKey = `blunderWatch:leaderboard:${date}`;

    const topUsers = await redis.zrevrange(leaderboardKey, 0, limit - 1, 'WITHSCORES');

    // Batch-fetch all summaries in one round trip
    const usernames: string[] = [];
    for (let i = 0; i < topUsers.length; i += 2) {
      usernames.push(topUsers[i]);
    }

    const summaryKeys = usernames.map((u) => `blunderWatch:summary:${date}:${u}`);
    const summaryResults = summaryKeys.length > 0 ? await redis.mget(...summaryKeys) : [];

    const leaderboard: LeaderboardEntry[] = usernames.map((username, idx) => {
      const summaryRaw = summaryResults[idx];
      const summary = summaryRaw ? JSON.parse(summaryRaw) : null;
      return {
        rank: idx + 1,
        username,
        score: summary?.score ?? 0,
        blundersCaught: summary?.blundersCaught ?? 0,
        falsePositives: summary?.falsePositives ?? 0,
        timestamp: summary?.timestamp ?? 0,
      };
    });

    let userRank: LeaderboardEntry | null = null;
    if (usernameParam) {
      const rankRaw = await redis.zrevrank(leaderboardKey, usernameParam);
      if (rankRaw !== null && rankRaw >= limit) {
        const summaryKey = `blunderWatch:summary:${date}:${usernameParam}`;
        const summaryRaw = await redis.get(summaryKey);
        const summary = summaryRaw ? JSON.parse(summaryRaw) : null;
        userRank = {
          rank: rankRaw + 1,
          username: usernameParam,
          score: summary?.score ?? 0,
          blundersCaught: summary?.blundersCaught ?? 0,
          falsePositives: summary?.falsePositives ?? 0,
          timestamp: summary?.timestamp ?? 0,
        };
      }
    }

    const totalPlayers = await redis.zcard(leaderboardKey);

    return reply(
      leaderboardEndpoint,
      200,
      { leaderboard, userRank, totalPlayers, date },
      { 'Cache-Control': 'public, max-age=60' },
    );
  } catch (error) {
    console.error('BlunderWatch leaderboard API error:', error);
    return reply(leaderboardEndpoint, 500, { error: 'Failed to fetch leaderboard.' });
  }
}
