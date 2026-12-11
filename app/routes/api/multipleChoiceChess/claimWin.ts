import type { ActionFunctionArgs } from 'react-router';
import {
  ABANDONMENT_THRESHOLD_MS,
  claimWinByAbandonment,
  getGame,
  normalizeGameId,
} from '~/utils/multipleChoiceChess/gameState.server';

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const body = (await request.json()) as { game_id?: unknown; player_id?: unknown };
    const gameId = normalizeGameId(body?.game_id);
    const playerId = body?.player_id;

    if (!gameId || typeof playerId !== 'string' || !playerId) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const game = await getGame(gameId);
    if (!game) {
      return Response.json({ error: 'Game not found' }, { status: 404 });
    }
    if (game.status !== 'active') {
      return Response.json({ error: 'Game is not active' }, { status: 409 });
    }

    const isWhite = game.white_id === playerId;
    const isBlack = game.black_id === playerId;
    if (!isWhite && !isBlack) {
      return Response.json({ error: 'Not a player in this game' }, { status: 403 });
    }

    const claimingColor: 'white' | 'black' = isWhite ? 'white' : 'black';
    const opponentLastSeen = isWhite ? game.black_last_seen : game.white_last_seen;
    const inactiveFor = Date.now() - opponentLastSeen;

    if (opponentLastSeen === 0 || inactiveFor < ABANDONMENT_THRESHOLD_MS) {
      return Response.json({ error: 'Opponent is still active', inactiveForMs: inactiveFor }, { status: 409 });
    }

    const claimed = await claimWinByAbandonment(gameId, claimingColor);
    if (!claimed) {
      return Response.json({ error: 'Game is no longer eligible for abandonment claim' }, { status: 409 });
    }

    return Response.json({ ok: true });
  } catch (err) {
    console.error('Claim win error:', err);
    return Response.json({ error: 'Failed to claim win' }, { status: 500 });
  }
}
