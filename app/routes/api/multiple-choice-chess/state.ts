import type { LoaderFunctionArgs } from 'react-router';
import { state } from '~/contracts/multiple-choice-chess';
import { parseQuery, reply } from '~/utils/contract.server';
import { colorOf, getGame, publicView, touchPlayer } from '~/features/multiple-choice-chess/server/game-state.server';

const SEEN_WRITE_MS = 3_000;

export async function loader({ request }: LoaderFunctionArgs) {
  const query = parseQuery(state.query, request);
  if (!query.ok) return reply(state, 400, { error: query.error });
  const { gameId, playerId } = query.data;

  try {
    const game = await getGame(gameId);
    if (!game) {
      return reply(state, 404, { error: 'Game not found' });
    }

    // Touch the requesting player's lastSeen so the opponent can detect
    // abandonment when polling stops. At most every SEEN_WRITE_MS per player:
    // the banner and claim-win thresholds are 45 s and 90 s, so finer is wasted writes.
    if (playerId && game.status !== 'complete') {
      const color = colorOf(game, playerId);
      const lastSeen = color === 'white' ? game.whiteLastSeen : game.blackLastSeen;
      if (color && Date.now() - lastSeen >= SEEN_WRITE_MS) await touchPlayer(gameId, color);
    }

    // Never the stored game: that holds both players' ids.
    return reply(state, 200, publicView(game, playerId), { 'Cache-Control': 'no-store' });
  } catch (err) {
    console.error('State fetch error:', err);
    return reply(state, 500, { error: 'Failed to fetch game state' });
  }
}
