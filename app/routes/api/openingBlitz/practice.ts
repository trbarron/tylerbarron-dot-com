import type { ActionFunctionArgs } from 'react-router';
import { usernameFor, validToken } from '~/features/openingBlitz/server/leaderboard.server';
import { append, entries, readPage } from '~/features/openingBlitz/server/practiceLog.server';
import { checkRateLimit } from '~/utils/rateLimit.server';
import { getRedisClient } from '~/utils/redis.server';

const fail = (status: number) => Response.json({ error: 'Practice log unavailable.' }, { status });

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return fail(405);
  const raw = await request.text();
  if (Buffer.byteLength(raw) > 256 * 1024) return fail(413);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail(400);
  }
  if (!validToken(body?.token)) return fail(401);
  const limit = await checkRateLimit(request, 'openingBlitz', 'practice', { max: 1800, windowSeconds: 3600 });
  if (!limit.allowed) return fail(429);
  try {
    const user = await usernameFor(getRedisClient(), body.token);
    if (!user) return fail(401);
    const player = user.toLowerCase();
    if (body.action === 'read') {
      if (body.after !== undefined && (typeof body.after !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(body.after)))
        return fail(400);
      return Response.json(await readPage(player, body.after), { headers: { 'Cache-Control': 'no-store' } });
    }
    const records = entries(body.device, body.events);
    if (body.action !== 'append' || !records) return fail(400);
    await append(player, records);
    return Response.json({ saved: true });
  } catch (error) {
    console.error('Practice log request failed', error instanceof Error ? error.name : 'unknown');
    return fail(503);
  }
}
