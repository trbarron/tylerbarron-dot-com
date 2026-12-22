// What one player's page knows about a game, and how each answer from the
// server changes it. Pure: useMultipleChoiceChessGame fetches, waits and draws.
//
// Responses can be lost or arrive late, so nothing here assumes the last
// request worked. While a game is on, every phase but the moment a move is
// being sent keeps polling, and any fresh answer puts the page right.

import { Chess } from 'chess.js';
import type { PublicGame } from '~/contracts/multipleChoiceChess';
import { parseUci } from '~/utils/chess/moves';
import type { MoveHistoryEntry } from './types';

export type Phase =
  'loading_engine' | 'waiting_opponent' | 'my_thinking' | 'my_choosing' | 'submitting' | 'opp_turn' | 'game_over';

export interface Session {
  phase: Phase;
  /** The game as last heard, plus your own move while it's being sent. Null until the first answer. */
  game: PublicGame | null;
  /** `last_updated` of the newest answer taken in. */
  lastUpdated: number;
  history: MoveHistoryEntry[];
}

export const NEW_SESSION: Session = { phase: 'loading_engine', game: null, lastUpdated: 0, history: [] };

/**
 * How often to ask the server, by phase; null for not at all. Your own turn
 * polls too: polls are how the server knows you're still there, and how you
 * hear that your opponent resigned. Well inside the 90 s after which an
 * opponent may claim the win, even at a hidden tab's one timer a minute.
 */
export function pollInterval(phase: Phase): number | null {
  switch (phase) {
    case 'opp_turn':
      return 1200;
    case 'waiting_opponent':
      return 4000;
    case 'my_thinking':
    case 'my_choosing':
      return 10_000;
    case 'loading_engine':
    case 'submitting':
    case 'game_over':
      return null;
  }
}

const other = (color: 'white' | 'black') => (color === 'white' ? 'black' : 'white');

function lastMoveOf(game: PublicGame, fenBefore: string): MoveHistoryEntry {
  const uci = game.last_move;
  let san = uci;
  try {
    san = new Chess(fenBefore).move(parseUci(uci)).san;
  } catch {
    // A move we never heard about came in between, so this one can't be replayed.
  }
  return { color: other(game.turn), san, uci, rank: game.last_move_rank, fenBefore, fenAfter: game.fen };
}

/** Take in the server's view. The same session comes back when there's nothing new in it. */
export function receive(session: Session, game: PublicGame): Session {
  const known = session.game;
  // The move being sent decides what comes next, and a finished game stays finished.
  if (session.phase === 'submitting' || session.phase === 'game_over') return session;
  if (known && game.last_updated < session.lastUpdated) return session;
  if (known && game.last_updated === session.lastUpdated) {
    if (known.white_last_seen === game.white_last_seen && known.black_last_seen === game.black_last_seen)
      return session;
    const { white_last_seen, black_last_seen } = game;
    return { ...session, game: { ...known, white_last_seen, black_last_seen } };
  }

  const moved = known !== null && game.last_move !== '' && game.fen !== known.fen;
  const phase: Phase =
    game.status === 'complete'
      ? 'game_over'
      : game.status === 'waiting'
        ? 'waiting_opponent'
        : game.turn === game.you
          ? 'my_thinking'
          : 'opp_turn';
  return {
    phase,
    game,
    lastUpdated: game.last_updated,
    history: moved ? [...session.history, lastMoveOf(game, known.fen)] : session.history,
  };
}

/** Your engine's choices for `fen` are in. Ignored if the game went on or ended while it was thinking. */
export function choicesReady(session: Session, fen: string): Session {
  return session.phase === 'my_thinking' && session.game?.fen === fen ? { ...session, phase: 'my_choosing' } : session;
}

/** Show your move on the board while it's being sent. */
export function submit(session: Session, move: { uci: string; san: string; rank: number }): Session {
  const { game } = session;
  if (!game || session.phase !== 'my_choosing') return session;
  const chess = new Chess(game.fen);
  chess.move(parseUci(move.uci));
  const fenAfter = chess.fen();
  return {
    ...session,
    phase: 'submitting',
    game: { ...game, fen: fenAfter, turn: other(game.turn), last_move: move.uci, last_move_rank: move.rank },
    history: [...session.history, { ...move, color: game.turn, fenBefore: game.fen, fenAfter }],
  };
}

/** The server saved the move. Polling picks up from here, whether or not anything more is heard now. */
export const saved = (session: Session): Session =>
  session.phase === 'submitting' ? { ...session, phase: 'opp_turn' } : session;

/** The move was refused, or no answer came: back to choosing. If it was saved after all, the next answer says so. */
export const refused = (session: Session, before: Session): Session =>
  session.phase === 'submitting' ? before : session;
