import type { ActionFunctionArgs } from 'react-router';
import { claimWin } from '~/contracts/multiple-choice-chess';
import { methodNotAllowed, parse, reply } from '~/utils/contract.server';
import {
  ABANDONMENT_THRESHOLD_MS,
  claimWinByAbandonment,
  getGame,
} from '~/utils/multiple-choice-chess/game-state.server';

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return methodNotAllowed();

  try {
    const body = parse(claimWin.body, await request.json().catch(() => null));
    if (!body.ok) return reply(claimWin, 400, { error: body.error });
    const { game_id: gameId, player_id: playerId } = body.data;

    const game = await getGame(gameId);
    if (!game) {
      return reply(claimWin, 404, { error: 'Game not found' });
    }
    if (game.status !== 'active') {
      return reply(claimWin, 409, { error: 'Game is not active' });
    }

    const isWhite = game.white_id === playerId;
    const isBlack = game.black_id === playerId;
    if (!isWhite && !isBlack) {
      return reply(claimWin, 403, { error: 'Not a player in this game' });
    }

    const claimingColor: 'white' | 'black' = isWhite ? 'white' : 'black';
    const opponentLastSeen = isWhite ? game.black_last_seen : game.white_last_seen;
    const inactiveFor = Date.now() - opponentLastSeen;

    if (opponentLastSeen === 0 || inactiveFor < ABANDONMENT_THRESHOLD_MS) {
      return reply(claimWin, 409, { error: 'Opponent is still active', inactiveForMs: inactiveFor });
    }

    const claimed = await claimWinByAbandonment(gameId, claimingColor);
    if (!claimed) {
      return reply(claimWin, 409, { error: 'Game is no longer eligible for abandonment claim' });
    }

    return reply(claimWin, 200, { ok: true });
  } catch (err) {
    console.error('Claim win error:', err);
    return reply(claimWin, 500, { error: 'Failed to claim win' });
  }
}
