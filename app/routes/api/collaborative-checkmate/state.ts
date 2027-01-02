import type { LoaderFunctionArgs } from 'react-router';
import { state } from '~/contracts/collaborative-checkmate';
import { parseQuery, reply } from '~/utils/contract.server';
import { getGame } from '~/features/collaborative-checkmate/server/game.server';

/** The poll (every POLL_MS). Also how turns end: see game.server.ts. */
export async function loader({ request }: LoaderFunctionArgs) {
  const query = parseQuery(state.query, request);
  if (!query.ok) return reply(state, 400, { error: query.error });
  const { gameId, playerId } = query.data;
  try {
    const game = await getGame(gameId, playerId ?? null);
    if (!game) return reply(state, 404, { error: 'Game not found.' });
    return reply(state, 200, game, { 'Cache-Control': 'no-store' });
  } catch (err) {
    console.error('Collaborative Checkmate state error:', err);
    return reply(state, 500, { error: 'Could not load the game.' });
  }
}
