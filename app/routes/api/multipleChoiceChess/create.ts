import type { ActionFunctionArgs } from 'react-router';
import { create } from '~/contracts/multipleChoiceChess';
import { methodNotAllowed, reply } from '~/utils/contract.server';
import {
  createGame,
  generateGameId,
  generatePlayerId,
  getGame,
  publicView,
} from '~/utils/multipleChoiceChess/gameState.server';
import { checkRateLimit } from '~/utils/rateLimit.server';

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return methodNotAllowed();

  // Each game is a day-long Redis key, and anyone can ask for one.
  const limit = await checkRateLimit(request, 'multipleChoiceChess', 'create', create.rateLimits[0]);
  if (!limit.allowed) {
    return reply(
      create,
      429,
      { error: 'Too many games started from this address. Try again later.' },
      { 'Retry-After': String(limit.retryAfter) },
    );
  }

  try {
    // Generate a unique game ID, retrying on collision
    let gameId = generateGameId();
    for (let i = 0; i < 5; i++) {
      const existing = await getGame(gameId);
      if (!existing) break;
      gameId = generateGameId();
    }

    const playerId = generatePlayerId();
    const state = await createGame(gameId, playerId);

    return reply(create, 200, {
      game_id: gameId,
      player_id: playerId,
      color: 'white',
      state: publicView(state, playerId),
    });
  } catch (err) {
    console.error('Create game error:', err);
    return reply(create, 500, { error: 'Failed to create game' });
  }
}
