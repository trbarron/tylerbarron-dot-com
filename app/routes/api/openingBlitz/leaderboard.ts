// GET /api/openingBlitz/leaderboard?username=<name>
// → Standings: the all-players total, the top players, and that player's row.

import type { LoaderFunctionArgs } from 'react-router';
import { standings, validUsername } from '~/features/openingBlitz/server/leaderboard.server';
import { getRedisClient } from '~/utils/redis.server';

export async function loader({ request }: LoaderFunctionArgs) {
  const username = new URL(request.url).searchParams.get('username');
  try {
    return Response.json(await standings(getRedisClient(), validUsername(username) ? username : null), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('Opening Blitz leaderboard failed:', error);
    return Response.json({ error: 'Leaderboard unavailable.' }, { status: 500 });
  }
}
