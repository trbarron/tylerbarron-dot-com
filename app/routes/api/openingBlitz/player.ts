// POST /api/openingBlitz/player  { username, unclaimed? } → { username, token }
// Uses a username in this browser, claiming it if it's new; another device can
// enter the same name. `unclaimed` credits a run posted just before.

import type { ActionFunctionArgs } from 'react-router';
import { claimUsername, validUsername } from '~/features/openingBlitz/server/leaderboard.server';
import { checkRateLimit } from '~/utils/rateLimit.server';
import { getRedisClient } from '~/utils/redis.server';

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405 });
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const { username, unclaimed } = body ?? {};
  if (!validUsername(username)) {
    return Response.json({ error: 'Use 2–20 letters, numbers or underscores.' }, { status: 400 });
  }
  const limit = await checkRateLimit(request, 'openingBlitz', 'player', { max: 10, windowSeconds: 3600 });
  if (!limit.allowed) {
    return Response.json(
      { error: 'Too many usernames from this address. Try again later.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } },
    );
  }
  try {
    return Response.json(await claimUsername(getRedisClient(), username, unclaimed));
  } catch (error) {
    console.error('Opening Blitz username claim failed:', error);
    return Response.json({ error: 'Couldn’t save the username.' }, { status: 500 });
  }
}
