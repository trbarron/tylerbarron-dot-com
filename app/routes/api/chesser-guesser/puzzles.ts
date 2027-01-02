import type { LoaderFunctionArgs } from 'react-router';
import { DailyPuzzleSet, puzzles } from '~/contracts/chesser-guesser';
import { parseQuery, readStored, reply } from '~/utils/contract.server';
import { getRedisClient } from '~/utils/redis.server';
import { getTodayDateString } from '~/utils/daily-submission';
import type { ChessPuzzle } from '~/features/chesser-guesser/lib/types';
import { checkRateLimit } from '~/utils/rate-limit.server';
import { fetchPosition } from '~/features/chesser-guesser/server/puzzle-source.server';

const REDIS_KEY_PREFIX = 'chesserGuesser:dailyPuzzles:';
const TTL_7_DAYS = 7 * 24 * 60 * 60;

const TRIES = 3;

/** Throws after the last try: a placeholder would be scored, and kept as the day's puzzle. */
async function fetchSinglePuzzle(index: number): Promise<ChessPuzzle> {
  for (let attempt = 1; ; attempt++) {
    try {
      // Three of these and their waits fit in the Lambda's 30 s.
      return await fetchPosition(AbortSignal.timeout(8000));
    } catch (error) {
      console.error(`Error fetching puzzle ${index} (${attempt}/${TRIES}):`, error);
      if (attempt === TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

async function fetchDailyPuzzles(): Promise<ChessPuzzle[]> {
  // Fetch all 4 puzzles in parallel since they're independent
  return Promise.all([0, 1, 2, 3].map((i) => fetchSinglePuzzle(i)));
}

/**
 * Cache 4 positions per date in Redis on first request so everyone gets the
 * same daily puzzles without modifying the upstream Lambda.
 */
async function getDailyPuzzles(dateString: string): Promise<DailyPuzzleSet> {
  try {
    const redis = getRedisClient();
    const redisKey = `${REDIS_KEY_PREFIX}${dateString}`;
    const readCached = async () => {
      const cached = await redis.get(redisKey);
      if (!cached) return null;
      // A set that doesn't fit is an error, not a reason to deal everyone new puzzles mid-day.
      const set = readStored(DailyPuzzleSet, cached, redisKey);
      if (!set) throw new Error(`${redisKey} doesn't fit its contract`);
      return set;
    };

    const cached = await readCached();
    if (cached) return cached;

    const puzzles = await fetchDailyPuzzles();

    const dailySet: DailyPuzzleSet = {
      date: dateString,
      puzzles,
      seed: parseInt(dateString.replace(/-/g, ''), 10),
    };

    // Guesses are scored against the stored set, so if another request stored one first, deal that.
    const stored = await redis.set(redisKey, JSON.stringify(dailySet), 'EX', TTL_7_DAYS, 'NX');
    return stored ? dailySet : ((await readCached()) ?? dailySet);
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

    const verdict = await checkRateLimit(request, 'chesserGuesser', 'puzzles', puzzles.rateLimits[0]);
    if (!verdict.allowed) {
      return reply(
        puzzles,
        429,
        { error: 'Too many requests. Try again later.' },
        { 'Retry-After': String(verdict.retryAfter) },
      );
    }

    const puzzleSet = await getDailyPuzzles(dateString);

    return reply(puzzles, 200, puzzleSet, { 'Cache-Control': 'public, max-age=3600' });
  } catch (error) {
    console.error('Puzzles API error:', error);
    return reply(puzzles, 500, { error: 'Failed to fetch daily puzzles' });
  }
}
