import type { ActionFunctionArgs } from 'react-router';
import { resign } from '~/contracts/multiple-choice-chess';
import { methodNotAllowed, parse, reply } from '~/utils/contract.server';
import { getGame, resignGame } from '~/utils/multiple-choice-chess/game-state.server';

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return methodNotAllowed();

  try {
    const body = parse(resign.body, await request.json().catch(() => null));
    if (!body.ok) return reply(resign, 400, { error: body.error });
    const { game_id: gameId, player_id: playerId } = body.data;

    const game = await getGame(gameId);
    if (!game) {
      return reply(resign, 404, { error: 'Game not found' });
    }
    if (game.status !== 'active') {
      return reply(resign, 409, { error: 'Game is not active' });
    }

    const isWhite = game.white_id === playerId;
    const isBlack = game.black_id === playerId;
    if (!isWhite && !isBlack) {
      return reply(resign, 403, { error: 'Not a player in this game' });
    }

    const resigningColor: 'white' | 'black' = isWhite ? 'white' : 'black';
    const resigned = await resignGame(gameId, resigningColor);
    if (!resigned) {
      return reply(resign, 409, { error: 'Game is no longer active' });
    }

    return reply(resign, 200, { ok: true });
  } catch (err) {
    console.error('Resign error:', err);
    return reply(resign, 500, { error: 'Failed to resign' });
  }
}
