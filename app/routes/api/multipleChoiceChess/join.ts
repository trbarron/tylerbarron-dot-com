import type { ActionFunctionArgs } from 'react-router';
import { join } from '~/contracts/multipleChoiceChess';
import { methodNotAllowed, parse, reply } from '~/utils/contract.server';
import {
  joinGame,
  generatePlayerId,
  getAvailableGames,
  getGame,
  publicView,
} from '~/utils/multipleChoiceChess/gameState.server';

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return methodNotAllowed();

  try {
    // A missing or unreadable body is a quick match, like an empty one.
    const body = parse(join.body, (await request.json().catch(() => null)) ?? {});
    if (!body.ok) return reply(join, 404, { error: 'Game not found' });

    let targetGameId = body.data.game_id || undefined;

    // If no game_id supplied, attempt quick match from the available queue
    if (!targetGameId) {
      const available = await getAvailableGames();
      if (available.length === 0) {
        return reply(join, 404, { error: 'No available games. Create one instead.' });
      }
      targetGameId = available[0].game_id;
    }

    const game = await getGame(targetGameId);
    if (!game) {
      return reply(join, 404, { error: 'Game not found' });
    }
    if (game.status !== 'waiting') {
      return reply(join, 409, { error: 'Game is no longer available' });
    }

    const playerId = generatePlayerId();
    const updated = await joinGame(targetGameId, playerId);

    if (!updated) {
      // Someone else took the seat between the check above and the join.
      return reply(join, 409, { error: 'Game is no longer available' });
    }

    return reply(join, 200, {
      game_id: targetGameId,
      player_id: playerId,
      color: 'black',
      state: publicView(updated, playerId),
    });
  } catch (err) {
    console.error('Join game error:', err);
    return reply(join, 500, { error: 'Failed to join game' });
  }
}
