// POST /api/openingBlitz/run  { score, correct, attempts, token? } → { unclaimed? }
// Adds a finished run to the all-players total, and with a player's token to
// their own. The token rides in the body: CloudFront drops Authorization headers
// it doesn't key the cache on.

import type { ActionFunctionArgs } from 'react-router';
import { parseRun, recordRun, usernameFor, validToken } from '~/features/openingBlitz/server/leaderboard.server';
import { checkRateLimit } from '~/utils/rateLimit.server';
import { getRedisClient } from '~/utils/redis.server';

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const run = parseRun(body);
  if (!run) return Response.json({ error: 'Invalid run.' }, { status: 400 });
  const limit = await checkRateLimit(request, 'openingBlitz', 'run', { max: 120, windowSeconds: 3600 });
  if (!limit.allowed) {
    return Response.json(
      { error: 'Too many runs from this address. Try again later.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } },
    );
  }
  try {
    const redis = getRedisClient();
    const { token } = body as { token?: unknown };
    if (token !== undefined && !validToken(token)) return Response.json({ error: 'Unknown player.' }, { status: 401 });
    const username = token ? await usernameFor(redis, token) : null;
    if (token && !username) return Response.json({ error: 'Unknown player.' }, { status: 401 });
    return Response.json(await recordRun(redis, username, run));
  } catch (error) {
    console.error('Opening Blitz run post failed:', error);
    return Response.json({ error: 'Couldn’t post the run.' }, { status: 500 });
  }
}
