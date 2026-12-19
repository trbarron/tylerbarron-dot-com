// POST /api/blunderWatch/submit
// Body: { username, date, flags: [{ moveIndex, reactionTimeMs }] }
//
// Fetches blunder indices from Redis independently and re-calculates score
// server-side to prevent client-side score manipulation.

import type { ActionFunctionArgs } from 'react-router';
import { Flag, StoredGame, submit } from '~/contracts/blunderWatch';
import { methodNotAllowed, parse, readStored, reply } from '~/utils/contract.server';
import { getRedisClient } from '~/utils/redis.server';
import { calculateScore } from '~/utils/blunderWatch/scoring';
import { checkRateLimit } from '~/utils/rateLimit.server';
import { isRecentPuzzleDate } from '~/utils/dailySubmission';

const TTL_7_DAYS = 7 * 24 * 60 * 60;

function getTodayDateString(): string {
  return new Date().toISOString().split('T')[0];
}

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return methodNotAllowed();

  try {
    const body = parse(submit.body, await request.json().catch(() => null));
    if (!body.ok) return reply(submit, 400, { error: body.error });
    const { username, flags } = body.data;
    const today = getTodayDateString();
    const date = body.data.date ?? today;

    if (!isRecentPuzzleDate(date, today)) {
      return reply(submit, 400, { error: 'Only today’s or yesterday’s game can be submitted.' });
    }

    const limit = await checkRateLimit(request, 'blunderWatch', 'submit', submit.rateLimits[0]);
    if (!limit.allowed) {
      return reply(
        submit,
        429,
        { error: 'Too many submissions from this address. Try again later.' },
        { 'Retry-After': String(limit.retryAfter) },
      );
    }

    const redis = getRedisClient();

    // Prevent duplicate submissions
    const submissionKey = `blunderWatch:submission:${date}:${username}`;
    const existing = await redis.get(submissionKey);
    if (existing) {
      return reply(submit, 409, { error: 'You already submitted for today.' });
    }

    // Fetch authoritative game data from Redis
    const gameRaw = await redis.get(`blunderWatch:game:${date}`);
    if (!gameRaw) {
      return reply(submit, 404, { error: `No game found for ${date}.` });
    }

    const game = readStored(StoredGame, gameRaw, `blunderWatch:game:${date}`);
    if (!game) return reply(submit, 500, { error: 'Failed to submit score.' });
    const { blunderIndices, evals, gameId } = game;

    // Validate flags are within bounds
    const validFlags = flags.flatMap((raw) => {
      const flag = Flag.safeParse(raw).data;
      return flag && flag.moveIndex >= 0 && flag.moveIndex < game.moves.length && flag.reactionTimeMs >= 0
        ? [flag]
        : [];
    });

    // Server-side score calculation — ignores any client-side score claims
    const result = calculateScore(validFlags, blunderIndices, evals);
    const gameNumber = parseInt(gameId.replace('bw-', ''), 10);

    const submission = {
      username,
      date,
      score: result.totalScore,
      blundersCaught: result.blundersCaught,
      blundersMissed: result.blundersMissed,
      falsePositives: result.falsePositives,
      resultEmoji: result.resultEmoji,
      gameNumber,
      timestamp: Date.now(),
    };

    // Store submission (atomic NX to guard against race conditions)
    const wasSet = await redis.set(submissionKey, JSON.stringify(submission), 'EX', TTL_7_DAYS, 'NX');

    if (!wasSet) {
      return reply(submit, 409, { error: 'You already submitted for today.' });
    }

    // Update leaderboard ZSET — higher score = better rank
    const leaderboardKey = `blunderWatch:leaderboard:${date}`;
    const tieBreakScore = result.totalScore * 1e9 + (1e9 - (Date.now() % 1e9));
    await redis.zadd(leaderboardKey, tieBreakScore, username);
    await redis.expire(leaderboardKey, TTL_7_DAYS);

    // Store summary for leaderboard display
    const summaryKey = `blunderWatch:summary:${date}:${username}`;
    await redis.setex(summaryKey, TTL_7_DAYS, JSON.stringify(submission));

    // Get user's rank (1-based)
    const rankRaw = await redis.zrevrank(leaderboardKey, username);
    const rank = rankRaw !== null ? rankRaw + 1 : null;
    const totalPlayers = await redis.zcard(leaderboardKey);

    return reply(submit, 200, {
      ...result,
      rank,
      totalPlayers,
    });
  } catch (error) {
    console.error('BlunderWatch submit API error:', error);
    return reply(submit, 500, { error: 'Failed to submit score.' });
  }
}
