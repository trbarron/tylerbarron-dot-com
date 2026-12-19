// GET /api/openingBlitz/leaderboard?username=<name>
// → Standings: the all-players total, the top players, and that player's row.

import type { LoaderFunctionArgs } from 'react-router';
import { leaderboard } from '~/contracts/openingBlitz';
import { parseQuery, reply } from '~/utils/contract.server';
import { standings } from '~/features/openingBlitz/server/leaderboard.server';
import { getRedisClient } from '~/utils/redis.server';

export async function loader({ request }: LoaderFunctionArgs) {
  const query = parseQuery(leaderboard.query, request);
  const username = (query.ok && query.data.username) || null;
  try {
    return reply(leaderboard, 200, await standings(getRedisClient(), username), { 'Cache-Control': 'no-store' });
  } catch (error) {
    console.error('Opening Blitz leaderboard failed:', error);
    return reply(leaderboard, 500, { error: 'Leaderboard unavailable.' });
  }
}
