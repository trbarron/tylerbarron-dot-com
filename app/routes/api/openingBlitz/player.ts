// POST /api/openingBlitz/player  { username, unclaimed? } → { username, token }
// Uses a username in this browser, claiming it if it's new; another device can
// enter the same name. `unclaimed` credits a run posted just before.

import type { ActionFunctionArgs } from 'react-router';
import { player } from '~/contracts/openingBlitz';
import { methodNotAllowed, parse, reply } from '~/utils/contract.server';
import { claimUsername } from '~/features/openingBlitz/server/leaderboard.server';
import { checkRateLimit } from '~/utils/rateLimit.server';
import { getRedisClient } from '~/utils/redis.server';

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return methodNotAllowed();
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return reply(player, 400, { error: 'Invalid JSON.' });
  }
  const body = parse(player.body, raw ?? {});
  if (!body.ok) return reply(player, 400, { error: body.error });
  const { username, unclaimed } = body.data;
  const limit = await checkRateLimit(request, 'openingBlitz', 'player', player.rateLimits[0]);
  if (!limit.allowed) {
    return reply(
      player,
      429,
      { error: 'Too many usernames from this address. Try again later.' },
      { 'Retry-After': String(limit.retryAfter) },
    );
  }
  try {
    return reply(player, 200, await claimUsername(getRedisClient(), username, unclaimed));
  } catch (error) {
    console.error('Opening Blitz username claim failed:', error);
    return reply(player, 500, { error: 'Couldn’t save the username.' });
  }
}
