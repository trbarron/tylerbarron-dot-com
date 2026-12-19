// API Route: Get daily leaderboard
// GET /api/chesserGuesser/leaderboard?date=YYYY-MM-DD&limit=50

import type { LoaderFunctionArgs } from 'react-router';
import { leaderboard as leaderboardEndpoint, type LeaderboardEntry } from '~/contracts/chesserGuesser';
import { parseQuery, reply } from '~/utils/contract.server';
import { getRedisClient } from '~/utils/redis.server';
import { getTodayDateString } from '~/utils/chesserGuesser/seededRandom';
import { rateLimitMiddleware } from '~/utils/chesserGuesser/rateLimit.server';

/**
 * Get leaderboard for a specific date
 */
export async function loader({ request }: LoaderFunctionArgs) {
  try {
    const query = parseQuery(leaderboardEndpoint.query, request);
    if (!query.ok) return reply(leaderboardEndpoint, 400, { error: query.error });
    const dateString = query.data.date ?? getTodayDateString();
    const limit = query.data.limit ?? 50;
    const usernameParam = query.data.username;

    // Check rate limit
    const rateLimited = await rateLimitMiddleware(request, 'leaderboard');
    if (rateLimited) {
      return reply(leaderboardEndpoint, 429, rateLimited.error, rateLimited.headers);
    }

    const redis = getRedisClient();
    const leaderboardKey = `chesserGuesser:leaderboard:${dateString}`;

    // Get top N users from sorted set (ascending by score - lowest diff is best)
    const topUsers = await redis.zrange(leaderboardKey, 0, limit - 1, 'WITHSCORES');

    // Parse usernames and scores from ZRANGE result
    const usernames: string[] = [];
    const scores: number[] = [];
    for (let i = 0; i < topUsers.length; i += 2) {
      usernames.push(topUsers[i]);
      scores.push(parseInt(topUsers[i + 1], 10));
    }

    // Batch-fetch completed counts and summaries in two round trips instead of 2N
    const completedKeys = usernames.map((u) => `chesserGuesser:completed:${dateString}:${u}`);
    const summaryKeys = usernames.map((u) => `chesserGuesser:summary:${dateString}:${u}`);
    const [completedResults, summaryResults] = await Promise.all([
      completedKeys.length > 0 ? redis.mget(...completedKeys) : [],
      summaryKeys.length > 0 ? redis.mget(...summaryKeys) : [],
    ]);

    const leaderboard: LeaderboardEntry[] = usernames.map((username, idx) => {
      const completed = parseInt(completedResults[idx] || '0', 10);
      const summaryData = summaryResults[idx];
      const timestamp = summaryData ? JSON.parse(summaryData).lastUpdated : 0;
      return {
        rank: idx + 1,
        username,
        score: scores[idx],
        completedPuzzles: completed,
        timestamp,
      };
    });

    // If username provided, also get their rank if not in top N
    let userRank: LeaderboardEntry | null = null;
    if (usernameParam) {
      const userRankNumber = await redis.zrank(leaderboardKey, usernameParam);
      if (userRankNumber !== null) {
        const isInTopN = userRankNumber < limit;

        if (!isInTopN) {
          const userScore = await redis.zscore(leaderboardKey, usernameParam);
          const completedKey = `chesserGuesser:completed:${dateString}:${usernameParam}`;
          const completed = parseInt((await redis.get(completedKey)) || '0', 10);
          const summaryKey = `chesserGuesser:summary:${dateString}:${usernameParam}`;
          const summaryData = await redis.get(summaryKey);
          const timestamp = summaryData ? JSON.parse(summaryData).lastUpdated : 0;

          userRank = {
            rank: userRankNumber + 1,
            username: usernameParam,
            score: parseInt(userScore || '0', 10),
            completedPuzzles: completed,
            timestamp,
          };
        }
      }
    }

    // Get total number of players
    const totalPlayers = await redis.zcard(leaderboardKey);

    return reply(
      leaderboardEndpoint,
      200,
      { leaderboard, userRank, totalPlayers, date: dateString },
      { 'Cache-Control': 'public, max-age=60' },
    );
  } catch (error) {
    console.error('Leaderboard API error:', error);
    return reply(leaderboardEndpoint, 500, { error: 'Failed to fetch leaderboard' });
  }
}
