import type { ActionFunctionArgs } from 'react-router';
import { Chess } from 'chess.js';
import { move as moveEndpoint } from '~/contracts/multiple-choice-chess';
import { methodNotAllowed, parse, reply } from '~/utils/contract.server';
import { getGame, applyMove } from '~/utils/multiple-choice-chess/game-state.server';
import { parseUci } from '~/utils/chess/moves';
import { isThreefold, positionsAfter } from '~/utils/multiple-choice-chess/repetition';
import { pointsForRank } from '~/utils/multiple-choice-chess/scoring';

function incrementRankCounts(rank: number, rank1: number, rank2: number, rank4: number, rank6: number) {
  return {
    rank1: rank1 + (rank === 1 ? 1 : 0),
    rank2: rank2 + (rank === 2 ? 1 : 0),
    rank4: rank4 + (rank === 4 ? 1 : 0),
    rank6: rank6 + (rank === 6 ? 1 : 0),
  };
}

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return methodNotAllowed();

  try {
    // The rank is the player's own engine's opinion and is taken on trust (see
    // docs/multiple-choice-chess.md); the shape of what they send is not.
    const body = parse(moveEndpoint.body, await request.json().catch(() => null));
    if (!body.ok) return reply(moveEndpoint, 400, { error: body.error });
    const { game_id: gameId, player_id: playerId, move, rank, choices } = body.data;

    const game = await getGame(gameId);
    if (!game) {
      return reply(moveEndpoint, 404, { error: 'Game not found' });
    }
    if (game.status !== 'active') {
      return reply(moveEndpoint, 409, { error: 'Game is not active' });
    }

    const isWhite = game.white_id === playerId;
    const isBlack = game.black_id === playerId;
    if (!isWhite && !isBlack) {
      return reply(moveEndpoint, 403, { error: 'Not a player in this game' });
    }
    const playerColor = isWhite ? 'white' : 'black';
    if (game.turn !== playerColor) {
      return reply(moveEndpoint, 409, { error: 'Not your turn' });
    }

    const chess = new Chess(game.fen);
    try {
      chess.move(parseUci(move));
    } catch {
      return reply(moveEndpoint, 400, { error: 'Illegal move' });
    }

    const newFen = chess.fen();
    // `chess` knows only this position, so it can't see a repetition itself.
    const positions = positionsAfter(game.positions, game.fen, newFen);
    const repeated = isThreefold(positions);
    const nextTurn: 'white' | 'black' = game.turn === 'white' ? 'black' : 'white';

    const points = pointsForRank(rank);
    const newWhiteScore = game.white_score + (isWhite ? points : 0);
    const newBlackScore = game.black_score + (isBlack ? points : 0);
    const newWhiteMoves = game.white_moves + (isWhite ? 1 : 0);
    const newBlackMoves = game.black_moves + (isBlack ? 1 : 0);
    const whiteRanks = isWhite
      ? incrementRankCounts(rank, game.white_rank_1, game.white_rank_2, game.white_rank_4, game.white_rank_6)
      : {
          rank1: game.white_rank_1,
          rank2: game.white_rank_2,
          rank4: game.white_rank_4,
          rank6: game.white_rank_6,
        };
    const blackRanks = isBlack
      ? incrementRankCounts(rank, game.black_rank_1, game.black_rank_2, game.black_rank_4, game.black_rank_6)
      : {
          rank1: game.black_rank_1,
          rank2: game.black_rank_2,
          rank4: game.black_rank_4,
          rank6: game.black_rank_6,
        };

    let status: 'active' | 'complete' = 'active';
    let gameResult: 'white' | 'black' | 'draw' | '' = '';
    let resultReason = '';

    if (chess.isCheckmate()) {
      status = 'complete';
      gameResult = game.turn; // the player who just moved wins
      resultReason = 'checkmate';
    } else if (chess.isDraw() || repeated) {
      status = 'complete';
      gameResult = 'draw';
      resultReason = chess.isStalemate()
        ? 'stalemate'
        : chess.isInsufficientMaterial()
          ? 'insufficient_material'
          : repeated
            ? 'repetition'
            : 'fifty_moves';
    }

    const saved = await applyMove(gameId, game.fen, {
      fen: newFen,
      turn: nextTurn,
      move,
      rank,
      choices,
      positions,
      whiteScore: newWhiteScore,
      blackScore: newBlackScore,
      whiteMoves: newWhiteMoves,
      blackMoves: newBlackMoves,
      whiteRank1: whiteRanks.rank1,
      whiteRank2: whiteRanks.rank2,
      whiteRank4: whiteRanks.rank4,
      whiteRank6: whiteRanks.rank6,
      blackRank1: blackRanks.rank1,
      blackRank2: blackRanks.rank2,
      blackRank4: blackRanks.rank4,
      blackRank6: blackRanks.rank6,
      status,
      result: gameResult,
      resultReason,
    });
    if (!saved) {
      return reply(moveEndpoint, 409, { error: 'The game moved on. Refresh and try again.' });
    }

    return reply(moveEndpoint, 200, { ok: true, status, result: gameResult, result_reason: resultReason });
  } catch (err) {
    console.error('Move error:', err);
    return reply(moveEndpoint, 500, { error: 'Failed to apply move' });
  }
}
