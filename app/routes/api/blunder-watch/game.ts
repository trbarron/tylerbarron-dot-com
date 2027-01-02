import type { LoaderFunctionArgs } from 'react-router';
import { StoredGame, game } from '~/contracts/blunder-watch';
import { parseQuery, readStored, reply } from '~/utils/contract.server';
import { getRedisClient } from '~/utils/redis.server';
import { computePacing } from '~/features/blunder-watch/lib/pacing';
import { getTodayDateString } from '~/utils/daily-submission';

export async function loader({ request }: LoaderFunctionArgs) {
  const query = parseQuery(game.query, request);
  if (!query.ok) return reply(game, 400, { error: query.error });
  const date = query.data.date ?? getTodayDateString();

  try {
    const redis = getRedisClient();
    const key = `blunderWatch:game:${date}`;
    const [raw, expiresAt] = await Promise.all([redis.get(key), redis.pexpiretime(key)]);
    if (!raw) {
      return reply(game, 404, { error: `No game scheduled for ${date}.` });
    }

    const stored = readStored(StoredGame, raw, key);
    if (!stored) return reply(game, 500, { error: 'Failed to fetch game' });

    return reply(
      game,
      200,
      {
        gameNumber: parseInt(stored.gameId.replace('bw-', ''), 10),
        date: stored.date,
        whiteElo: stored.whiteElo,
        blackElo: stored.blackElo,
        moves: stored.moves,
        blunderCount: stored.blunderIndices.length,
        // Note: blunderIndices and evals are intentionally omitted from
        // this public endpoint to prevent cheating. The submit endpoint
        // looks them up server-side from Redis.
        pacing: computePacing(stored.moves.length),
        // Negative when the key has no expiry.
        expiresAt: expiresAt > 0 ? expiresAt : null,
      },
      { 'Cache-Control': 'public, max-age=3600' },
    );
  } catch (error) {
    console.error('BlunderWatch game API error:', error);
    return reply(game, 500, { error: 'Failed to fetch game' });
  }
}
