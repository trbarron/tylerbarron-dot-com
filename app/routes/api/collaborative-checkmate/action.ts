import type { ActionFunctionArgs } from 'react-router';
import { action as actionEndpoint } from '~/contracts/collaborative-checkmate';
import { methodNotAllowed, parse, reply } from '~/utils/contract.server';
import { playerAction } from '~/features/collaborative-checkmate/server/game.server';

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return methodNotAllowed();
  const body = parse(actionEndpoint.body, await request.json().catch(() => null));
  if (!body.ok) return reply(actionEndpoint, 400, { error: 'Bad request.' });
  const { gameId, playerId, action: playerAct } = body.data;
  try {
    const { game, error } = await playerAction(gameId, playerId, playerAct);
    if (!game) return reply(actionEndpoint, 404, { error: error ?? 'Game not found.' });
    return reply(actionEndpoint, 200, { game, error }, { 'Cache-Control': 'no-store' });
  } catch (err) {
    console.error('Collaborative Checkmate action error:', err);
    return reply(actionEndpoint, 500, { error: 'Could not do that. Try again.' });
  }
}
