// POST /api/openingBlitz/run  { score, correct, attempts, token? } → { unclaimed? }
// Adds a finished run to the all-players total, and with a player's token to
// their own. The token rides in the body: CloudFront drops Authorization headers
// it doesn't key the cache on.

import type { ActionFunctionArgs } from 'react-router';
import { run as runEndpoint } from '~/contracts/openingBlitz';
import { methodNotAllowed, parse, reply } from '~/utils/contract.server';
import { recordRun, usernameFor, validToken } from '~/features/openingBlitz/server/leaderboard.server';
import { checkRateLimit } from '~/utils/rateLimit.server';
import { getRedisClient } from '~/utils/redis.server';

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return methodNotAllowed();
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return reply(runEndpoint, 400, { error: 'Invalid JSON.' });
  }
  const body = parse(runEndpoint.body, raw);
  if (!body.ok) return reply(runEndpoint, 400, { error: 'Invalid run.' });
  const { token, ...run } = body.data;
  const limit = await checkRateLimit(request, 'openingBlitz', 'run', runEndpoint.rateLimits[0]);
  if (!limit.allowed) {
    return reply(
      runEndpoint,
      429,
      { error: 'Too many runs from this address. Try again later.' },
      { 'Retry-After': String(limit.retryAfter) },
    );
  }
  try {
    const redis = getRedisClient();
    if (token !== undefined && !validToken(token)) return reply(runEndpoint, 401, { error: 'Unknown player.' });
    const username = token ? await usernameFor(redis, token) : null;
    if (token && !username) return reply(runEndpoint, 401, { error: 'Unknown player.' });
    return reply(runEndpoint, 200, await recordRun(redis, username, run));
  } catch (error) {
    console.error('Opening Blitz run post failed:', error);
    return reply(runEndpoint, 500, { error: 'Couldn’t post the run.' });
  }
}
