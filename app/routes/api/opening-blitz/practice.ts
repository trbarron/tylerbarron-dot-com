import type { ActionFunctionArgs } from 'react-router';
import { practice } from '~/contracts/opening-blitz';
import { methodNotAllowed, parse, reply } from '~/utils/contract.server';
import { usernameFor, validToken } from '~/features/opening-blitz/server/leaderboard.server';
import { append, entries, readPage } from '~/features/opening-blitz/server/practice-log.server';
import { checkRateLimit } from '~/utils/rate-limit.server';
import { getRedisClient } from '~/utils/redis.server';

const MAX_BODY_BYTES = 256 * 1024;

const fail = (status: 400 | 401 | 413 | 429 | 503) => reply(practice, status, { error: 'Practice log unavailable.' });

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return methodNotAllowed('Practice log unavailable.');
  const raw = await request.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return fail(413);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail(400);
  }
  if (!validToken(body?.token)) return fail(401);
  const limit = await checkRateLimit(request, 'openingBlitz', 'practice', practice.rateLimits[0]);
  if (!limit.allowed) return fail(429);
  try {
    const user = await usernameFor(getRedisClient(), body.token);
    if (!user) return fail(401);
    const player = user.toLowerCase();
    const asked = parse(practice.body, body);
    if (!asked.ok) return fail(400);
    if (asked.data.action === 'read') {
      return reply(practice, 200, await readPage(player, asked.data.after), { 'Cache-Control': 'no-store' });
    }
    const records = entries(asked.data.device, body.events);
    if (!records) return fail(400);
    await append(player, records);
    return reply(practice, 200, { saved: true });
  } catch (error) {
    console.error('Practice log request failed', error instanceof Error ? error.name : 'unknown');
    return fail(503);
  }
}
