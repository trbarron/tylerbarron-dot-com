// API Route: Get daily puzzles
// GET /api/chesserGuesser/puzzles?date=YYYY-MM-DD

import type { LoaderFunctionArgs } from 'react-router';
import { DailyPuzzleSet, puzzles } from '~/contracts/chesserGuesser';
import { parseQuery, readStored, reply } from '~/utils/contract.server';
import { getRedisClient } from '~/utils/redis.server';
import { getTodayDateString } from '~/utils/chesserGuesser/seededRandom';
import type { ChessPuzzle } from '~/utils/chesserGuesser/types';
import { rateLimitMiddleware } from '~/utils/chesserGuesser/rateLimit.server';
import { fetchPosition } from '~/utils/chesserGuesser/puzzleSource.server';

const REDIS_KEY_PREFIX = 'chesserGuesser:dailyPuzzles:';
const TTL_7_DAYS = 7 * 24 * 60 * 60; // 7 days in seconds

/**
 * Fetch daily puzzles by calling the existing endpoint
 * Uses Redis cache to ensure all users get the same puzzles each day
 *
 * The strategy:
 * 1. On first request for a date, fetch 4 puzzles from the Lambda
 * 2. Cache them in Redis with the date as key
 * 3. All subsequent requests for that date get the cached puzzles
 *
 * This ensures deterministic daily puzzles without modifying the Lambda
 */
/**
 * Fetch a single puzzle with retries
 */
async function fetchSinglePuzzle(index: number): Promise<ChessPuzzle> {
  let retries = 3;
  while (retries > 0) {
    try {
      return await fetchPosition(AbortSignal.timeout(10000));
    } catch (error) {
      retries--;
      console.error(`Error fetching puzzle ${index} (${3 - retries}/3):`, error);

      if (retries === 0) {
        console.error(`Failed to fetch puzzle ${index} after 3 retries, using fallback`);
        return {
          fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
          eval: 0,
        };
      }
      // Wait a bit before retrying
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  // Unreachable, but satisfies TypeScript
  return { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', eval: 0 };
}

async function fetchDailyPuzzles(): Promise<ChessPuzzle[]> {
  // Fetch all 4 puzzles in parallel since they're independent
  return Promise.all([0, 1, 2, 3].map((i) => fetchSinglePuzzle(i)));
}

/**
 * Get or generate daily puzzles for a specific date
 * Uses Redis to ensure everyone gets the same puzzles each day
 */
async function getDailyPuzzles(dateString: string): Promise<DailyPuzzleSet> {
  try {
    const redis = getRedisClient();
    const redisKey = `${REDIS_KEY_PREFIX}${dateString}`;

    // Check if puzzles are cached in Redis
    const cached = await redis.get(redisKey);
    if (cached) {
      // A set that doesn't fit is an error, not a reason to deal everyone new puzzles mid-day.
      const set = readStored(DailyPuzzleSet, cached, redisKey);
      if (!set) throw new Error(`${redisKey} doesn't fit its contract`);
      return set;
    }

    // Fetch 4 puzzles from Lambda
    // The Redis cache ensures everyone gets the same puzzles for the day
    const puzzles = await fetchDailyPuzzles();

    const dailySet: DailyPuzzleSet = {
      date: dateString,
      puzzles,
      seed: parseInt(dateString.replace(/-/g, ''), 10),
    };

    // Cache in Redis with 7-day TTL
    // This is the key: first request generates and caches, all others read from cache
    await redis.setex(redisKey, TTL_7_DAYS, JSON.stringify(dailySet));

    return dailySet;
  } catch (error) {
    console.error('Error getting daily puzzles:', error);
    throw error;
  }
}

export async function loader({ request }: LoaderFunctionArgs) {
  try {
    const query = parseQuery(puzzles.query, request);
    if (!query.ok) return reply(puzzles, 400, { error: query.error });
    const dateString = query.data.date ?? getTodayDateString();

    // Check rate limit
    const rateLimited = await rateLimitMiddleware(request, 'puzzles');
    if (rateLimited) {
      return reply(puzzles, 429, rateLimited.error, rateLimited.headers);
    }

    const puzzleSet = await getDailyPuzzles(dateString);

    return reply(puzzles, 200, puzzleSet, { 'Cache-Control': 'public, max-age=3600' });
  } catch (error) {
    console.error('Puzzles API error:', error);
    return reply(puzzles, 500, { error: 'Failed to fetch daily puzzles' });
  }
}
