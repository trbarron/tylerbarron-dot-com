// GET /api/blunderWatch/game?date=YYYY-MM-DD

import type { LoaderFunctionArgs } from 'react-router';
import { StoredGame, game } from '~/contracts/blunderWatch';
import { parseQuery, readStored, reply } from '~/utils/contract.server';
import { getRedisClient } from '~/utils/redis.server';
import { computePacing } from '~/utils/blunderWatch/pacing';

function getTodayDateString(): string {
  return new Date().toISOString().split('T')[0];
}

export async function loader({ request }: LoaderFunctionArgs) {
  const query = parseQuery(game.query, request);
  if (!query.ok) return reply(game, 400, { error: query.error });
  const date = query.data.date ?? getTodayDateString();

  try {
    const raw = await getRedisClient().get(`blunderWatch:game:${date}`);
    if (!raw) {
      return reply(game, 404, { error: `No game scheduled for ${date}. Check back soon!` });
    }

    const stored = readStored(StoredGame, raw, `blunderWatch:game:${date}`);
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
      },
      { 'Cache-Control': 'public, max-age=3600' },
    );
  } catch (error) {
    console.error('BlunderWatch game API error:', error);
    return reply(game, 500, { error: 'Failed to fetch game' });
  }
}
