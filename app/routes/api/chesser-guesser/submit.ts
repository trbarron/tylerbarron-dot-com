import type { ActionFunctionArgs } from 'react-router';
import { DailyPuzzleSet, Submission, submit } from '~/contracts/chesser-guesser';
import { methodNotAllowed, parse, readStored, reply } from '~/utils/contract.server';
import { getRedisClient } from '~/utils/redis.server';
import { calculatePuzzleScore } from '~/features/chesser-guesser/lib/daily';
import { checkRateLimit } from '~/utils/rate-limit.server';
import { getTodayDateString, isRecentPuzzleDate } from '~/utils/daily-submission';

const TTL_7_DAYS = 7 * 24 * 60 * 60;

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return methodNotAllowed();

  try {
    const body = parse(submit.body, await request.json().catch(() => null));
    if (!body.ok) return reply(submit, 400, { error: body.error });
    const { username, puzzleIndex, guess } = body.data;

    const today = getTodayDateString();
    const dateString = body.data.date ?? today;
    if (!isRecentPuzzleDate(dateString, today)) {
      return reply(submit, 400, { error: 'Only today’s or yesterday’s puzzles can be submitted.' });
    }

    const limit = await checkRateLimit(request, 'chesserGuesser', 'submit', submit.rateLimits[0]);
    if (!limit.allowed) {
      return reply(
        submit,
        429,
        { error: 'Too many submissions from this address. Try again later.' },
        { 'Retry-After': String(limit.retryAfter) },
      );
    }

    const redis = getRedisClient();

    // Read eval from Redis rather than trusting client-supplied actualEval.
    const puzzleCacheKey = `chesserGuesser:dailyPuzzles:${dateString}`;
    const cachedPuzzles = await redis.get(puzzleCacheKey);
    if (!cachedPuzzles) {
      return reply(submit, 404, { error: 'Daily puzzles not found. Refresh and try again.' });
    }

    const dailyPuzzleSet = readStored(DailyPuzzleSet, cachedPuzzles, puzzleCacheKey);
    if (!dailyPuzzleSet?.puzzles[puzzleIndex]) {
      return reply(submit, 404, { error: 'Puzzle not found for this index.' });
    }

    const actualEval = dailyPuzzleSet.puzzles[puzzleIndex].eval;

    // Calculate score using server-verified eval
    const score = calculatePuzzleScore(guess, actualEval);

    // Store individual submission atomically (prevents race condition)
    const submission = {
      username,
      date: dateString,
      puzzleIndex,
      guess,
      actualEval,
      score,
      timestamp: Date.now(),
    };

    const submissionKey = `chesserGuesser:submission:${dateString}:${username}:${puzzleIndex}`;

    // Use SET with NX (only set if not exists) for atomic check-and-set
    const wasSet = await redis.set(submissionKey, JSON.stringify(submission), 'EX', TTL_7_DAYS, 'NX');

    const puzzleKeys = Array.from({ length: 4 }, (_, i) => `chesserGuesser:submission:${dateString}:${username}:${i}`);

    if (!wasSet) {
      // Usually a retry whose first answer was lost: send back what was saved, so the player can go on.
      const stored = (await redis.mget(...puzzleKeys)).map((raw) => readStored(Submission, raw, submissionKey));
      const first = stored[puzzleIndex];
      const totalScore = stored.reduce((sum, s) => sum + (s?.score ?? 0), 0);
      return reply(submit, 409, {
        error: 'You already submitted this puzzle',
        ...(first && { saved: { guess: first.guess, totalScore } }),
      });
    }

    // Update puzzles completed count
    const completedKey = `chesserGuesser:completed:${dateString}:${username}`;
    const newCompleted = await redis.incr(completedKey);
    await redis.expire(completedKey, TTL_7_DAYS);

    // Calculate total score by summing all individual puzzle scores from Redis
    const puzzleResults = await redis.mget(...puzzleKeys);
    let totalScore = 0;
    for (const puzzleData of puzzleResults) {
      if (puzzleData) {
        const puzzle = JSON.parse(puzzleData);
        totalScore += puzzle.score;
      }
    }

    // Update leaderboard ONLY if all 4 puzzles are completed
    if (newCompleted === 4) {
      const leaderboardKey = `chesserGuesser:leaderboard:${dateString}`;
      await redis.zadd(leaderboardKey, totalScore, username);
      await redis.expire(leaderboardKey, TTL_7_DAYS);
    }

    // Update user summary
    const summaryKey = `chesserGuesser:summary:${dateString}:${username}`;
    const summary = {
      username,
      date: dateString,
      totalScore,
      puzzlesCompleted: newCompleted,
      lastUpdated: Date.now(),
    };

    await redis.setex(summaryKey, TTL_7_DAYS, JSON.stringify(summary));

    return reply(submit, 200, {
      score,
      totalScore,
      puzzlesCompleted: newCompleted,
    });
  } catch (error) {
    console.error('Submit API error:', error);
    return reply(submit, 500, { error: 'Failed to submit puzzle score' });
  }
}
