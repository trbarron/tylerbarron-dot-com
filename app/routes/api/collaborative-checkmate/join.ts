import type { ActionFunctionArgs } from 'react-router';
import { join } from '~/contracts/collaborative-checkmate';
import { methodNotAllowed, parse, reply } from '~/utils/contract.server';
import { joinGame } from '~/features/collaborative-checkmate/server/game.server';
import { checkRateLimit } from '~/utils/rate-limit.server';

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return methodNotAllowed();
  const body = parse(join.body, await request.json().catch(() => null));
  if (!body.ok) return reply(join, 400, { error: body.error });
  const { gameId, playerId, isPrivate, elo } = body.data;
  try {
    const limit = await checkRateLimit(request, 'collaborativeCheckmate', 'join', join.rateLimits[0]);
    if (!limit.allowed) {
      return reply(
        join,
        429,
        { error: 'Too many games joined from this address. Try again later.' },
        { 'Retry-After': String(limit.retryAfter) },
      );
    }
    const game = await joinGame(gameId, playerId, { isPrivate: isPrivate === true, elo });
    return reply(join, 200, game, { 'Cache-Control': 'no-store' });
  } catch (err) {
    console.error('Collaborative Checkmate join error:', err);
    return reply(join, 500, { error: 'Could not join the game.' });
  }
}
