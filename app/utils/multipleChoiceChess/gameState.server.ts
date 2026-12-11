import { randomInt, randomUUID } from 'node:crypto';
import { openGames } from '~/utils/multiplayer/openGames.server';
import { getRedisClient } from '~/utils/redis.server';

const PREFIX = 'multipleChoiceChess';
const TTL = 24 * 60 * 60; // 24 hours
/** A player can claim a win if their opponent's last_seen is at least this old. */
export const ABANDONMENT_THRESHOLD_MS = 90_000;

export interface GameState {
  fen: string;
  turn: 'white' | 'black';
  white_id: string;
  black_id: string;
  white_score: number;
  black_score: number;
  white_moves: number;
  black_moves: number;
  white_rank_1: number;
  white_rank_2: number;
  white_rank_4: number;
  white_rank_6: number;
  black_rank_1: number;
  black_rank_2: number;
  black_rank_4: number;
  black_rank_6: number;
  status: 'waiting' | 'active' | 'complete';
  result: 'white' | 'black' | 'draw' | '';
  result_reason: string;
  last_move: string;
  last_move_rank: number;
  last_move_choices: string; // JSON array of 4 UCI moves
  created_at: number;
  last_updated: number;
  white_last_seen: number; // ms timestamp; 0 = never (still vacant slot)
  black_last_seen: number;
}

/**
 * What a client is allowed to see. A player id is the only thing that proves
 * who is moving, so the stored ids never leave the server: a client learns
 * which colour it is (`you`) and nothing about the other seat.
 */
export type PublicGameState = Omit<GameState, 'white_id' | 'black_id'> & { you: 'white' | 'black' | null };

export function colorOf(game: GameState, playerId: string | null | undefined): 'white' | 'black' | null {
  if (!playerId) return null;
  if (game.white_id === playerId) return 'white';
  if (game.black_id === playerId) return 'black';
  return null;
}

export function publicView(game: GameState, playerId: string | null | undefined): PublicGameState {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { white_id, black_id, ...rest } = game;
  return { ...rest, you: colorOf(game, playerId) };
}

/** Game codes are lower-case; every read and write goes through this. */
export function normalizeGameId(gameId: unknown): string | null {
  if (typeof gameId !== 'string') return null;
  const id = gameId.toLowerCase().trim();
  return /^[a-z0-9]{1,12}$/.test(id) ? id : null;
}

export const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function gameKey(gameId: string): string {
  return `${PREFIX}:game:${gameId}`;
}

const available = openGames(`${PREFIX}:available`, TTL * 1000);

export function generateGameId(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < 6; i++) {
    id += chars[randomInt(chars.length)];
  }
  return id;
}

/** The player's secret: unguessable, and never sent to anyone but the player it belongs to. */
export function generatePlayerId(): string {
  return `p_${randomUUID()}`;
}

function parseGame(data: Record<string, string>): GameState {
  return {
    fen: data.fen,
    turn: data.turn as 'white' | 'black',
    white_id: data.white_id,
    black_id: data.black_id,
    white_score: Number(data.white_score),
    black_score: Number(data.black_score),
    white_moves: Number(data.white_moves),
    black_moves: Number(data.black_moves),
    white_rank_1: Number(data.white_rank_1 ?? 0),
    white_rank_2: Number(data.white_rank_2 ?? 0),
    white_rank_4: Number(data.white_rank_4 ?? 0),
    white_rank_6: Number(data.white_rank_6 ?? 0),
    black_rank_1: Number(data.black_rank_1 ?? 0),
    black_rank_2: Number(data.black_rank_2 ?? 0),
    black_rank_4: Number(data.black_rank_4 ?? 0),
    black_rank_6: Number(data.black_rank_6 ?? 0),
    status: data.status as 'waiting' | 'active' | 'complete',
    result: data.result as 'white' | 'black' | 'draw' | '',
    result_reason: data.result_reason,
    last_move: data.last_move,
    last_move_rank: Number(data.last_move_rank),
    last_move_choices: data.last_move_choices,
    created_at: Number(data.created_at),
    last_updated: Number(data.last_updated),
    white_last_seen: Number(data.white_last_seen ?? 0),
    black_last_seen: Number(data.black_last_seen ?? 0),
  };
}

export async function createGame(gameId: string, playerId: string): Promise<GameState> {
  const redis = getRedisClient();
  const now = Date.now();

  const state: GameState = {
    fen: INITIAL_FEN,
    turn: 'white',
    white_id: playerId,
    black_id: '',
    white_score: 0,
    black_score: 0,
    white_moves: 0,
    black_moves: 0,
    white_rank_1: 0,
    white_rank_2: 0,
    white_rank_4: 0,
    white_rank_6: 0,
    black_rank_1: 0,
    black_rank_2: 0,
    black_rank_4: 0,
    black_rank_6: 0,
    status: 'waiting',
    result: '',
    result_reason: '',
    last_move: '',
    last_move_rank: 0,
    last_move_choices: '[]',
    created_at: now,
    last_updated: now,
    white_last_seen: now,
    black_last_seen: 0,
  };

  await redis.hset(gameKey(gameId), {
    fen: state.fen,
    turn: state.turn,
    white_id: state.white_id,
    black_id: state.black_id,
    white_score: '0',
    black_score: '0',
    white_moves: '0',
    black_moves: '0',
    white_rank_1: '0',
    white_rank_2: '0',
    white_rank_4: '0',
    white_rank_6: '0',
    black_rank_1: '0',
    black_rank_2: '0',
    black_rank_4: '0',
    black_rank_6: '0',
    status: state.status,
    result: '',
    result_reason: '',
    last_move: '',
    last_move_rank: '0',
    last_move_choices: '[]',
    created_at: String(now),
    last_updated: String(now),
    white_last_seen: String(now),
    black_last_seen: '0',
  });
  await redis.expire(gameKey(gameId), TTL);
  await available.add(gameId, now);

  return state;
}

export async function getGame(gameId: string): Promise<GameState | null> {
  const redis = getRedisClient();
  const data = await redis.hgetall(gameKey(gameId));
  if (!data || !data.fen) return null;
  return parseGame(data);
}

// Take the black seat only if the game is still waiting, in one step: two
// people joining at once can't both get it.
const JOIN_SCRIPT = `
if redis.call('HGET', KEYS[1], 'status') ~= 'waiting' then return 0 end
redis.call('HSET', KEYS[1], 'black_id', ARGV[1], 'status', 'active', 'last_updated', ARGV[2], 'black_last_seen', ARGV[2], 'white_last_seen', ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[3])
return 1`;

export async function joinGame(gameId: string, playerId: string): Promise<GameState | null> {
  const redis = getRedisClient();
  const now = Date.now();
  // white_last_seen is refreshed too: the creator is about to receive the join.
  const joined = await redis.eval(JOIN_SCRIPT, 1, gameKey(gameId), playerId, String(now), String(TTL));
  if (joined !== 1) return null;
  await available.remove(gameId);
  return getGame(gameId);
}

// Refresh a player's last_seen only while the game exists and is not complete,
// so a late poll after expiry never creates a TTL-less zombie hash.
const TOUCH_SCRIPT = `
if redis.call('EXISTS', KEYS[1]) == 0 or redis.call('HGET', KEYS[1], 'status') == 'complete' then return 0 end
redis.call('HSET', KEYS[1], ARGV[1], ARGV[2])
return 1`;

// Mark a player as currently active. Called from the state poller so we can
// detect abandonment when a player stops polling.
export async function touchPlayer(gameId: string, color: 'white' | 'black'): Promise<void> {
  const redis = getRedisClient();
  const field = color === 'white' ? 'white_last_seen' : 'black_last_seen';
  await redis.eval(TOUCH_SCRIPT, 1, gameKey(gameId), field, String(Date.now()));
}

// End a game by abandonment only if it is still active AND the opponent's
// last_seen is still at or past the inactivity threshold, in one atomic step.
const CLAIM_WIN_SCRIPT = `
if redis.call('HGET', KEYS[1], 'status') ~= 'active' then return 0 end
local seen = tonumber(redis.call('HGET', KEYS[1], ARGV[1])) or 0
if seen == 0 or (tonumber(ARGV[2]) - seen) < tonumber(ARGV[3]) then return 0 end
redis.call('HSET', KEYS[1], 'status', 'complete', 'result', ARGV[4], 'result_reason', 'abandonment', 'last_updated', ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[5])
return 1`;

// End a game because the opponent abandoned. Returns false when the game already
// ended or the opponent became active again before the claim could be saved.
export async function claimWinByAbandonment(
  gameId: string,
  claimingColor: 'white' | 'black',
  thresholdMs = ABANDONMENT_THRESHOLD_MS,
): Promise<boolean> {
  const redis = getRedisClient();
  const now = Date.now();
  const opponentSeenField = claimingColor === 'white' ? 'black_last_seen' : 'white_last_seen';
  const saved = await redis.eval(
    CLAIM_WIN_SCRIPT,
    1,
    gameKey(gameId),
    opponentSeenField,
    String(now),
    String(thresholdMs),
    claimingColor,
    String(TTL),
  );
  return saved === 1;
}

export interface MoveUpdate {
  fen: string;
  turn: 'white' | 'black';
  move: string;
  rank: number;
  choices: string[];
  whiteScore: number;
  blackScore: number;
  whiteMoves: number;
  blackMoves: number;
  whiteRank1: number;
  whiteRank2: number;
  whiteRank4: number;
  whiteRank6: number;
  blackRank1: number;
  blackRank2: number;
  blackRank4: number;
  blackRank6: number;
  status: 'active' | 'complete';
  result: 'white' | 'black' | 'draw' | '';
  resultReason: string;
}

// Save a move only if the position is still the one it was played from and the
// game is still active, so a move sent twice (or racing a resignation) applies once.
const MOVE_SCRIPT = `
if redis.call('HGET', KEYS[1], 'fen') ~= ARGV[1] or redis.call('HGET', KEYS[1], 'status') ~= 'active' then return 0 end
redis.call('HSET', KEYS[1], unpack(ARGV, 3))
redis.call('EXPIRE', KEYS[1], ARGV[2])
return 1`;

/** Returns false when the game moved on before this move could be saved. */
export async function applyMove(gameId: string, fromFen: string, update: MoveUpdate): Promise<boolean> {
  const redis = getRedisClient();
  const now = Date.now();

  // Refresh the moving player's last_seen atomically alongside the move so an
  // opponent's in-flight abandonment claim cannot beat a live move.
  const moverSeenField = update.turn === 'white' ? 'black_last_seen' : 'white_last_seen';
  const fields: Record<string, string> = {
    fen: update.fen,
    turn: update.turn,
    last_move: update.move,
    last_move_rank: String(update.rank),
    last_move_choices: JSON.stringify(update.choices),
    white_score: String(update.whiteScore),
    black_score: String(update.blackScore),
    white_moves: String(update.whiteMoves),
    black_moves: String(update.blackMoves),
    white_rank_1: String(update.whiteRank1),
    white_rank_2: String(update.whiteRank2),
    white_rank_4: String(update.whiteRank4),
    white_rank_6: String(update.whiteRank6),
    black_rank_1: String(update.blackRank1),
    black_rank_2: String(update.blackRank2),
    black_rank_4: String(update.blackRank4),
    black_rank_6: String(update.blackRank6),
    status: update.status,
    result: update.result,
    result_reason: update.resultReason,
    last_updated: String(now),
    [moverSeenField]: String(now),
  };
  const saved = await redis.eval(
    MOVE_SCRIPT,
    1,
    gameKey(gameId),
    fromFen,
    String(TTL),
    ...Object.entries(fields).flat(),
  );
  return saved === 1;
}

// Resign only if the game is still active, so a stale resign can never clobber
// a completed checkmate, draw, abandonment claim, or the opponent's resignation.
const RESIGN_SCRIPT = `
if redis.call('HGET', KEYS[1], 'status') ~= 'active' then return 0 end
redis.call('HSET', KEYS[1], 'status', 'complete', 'result', ARGV[1], 'result_reason', 'resignation', 'last_updated', ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[3])
return 1`;

/** Returns false when the game already ended before this resignation could be saved. */
export async function resignGame(gameId: string, resigningColor: 'white' | 'black'): Promise<boolean> {
  const redis = getRedisClient();
  const now = Date.now();
  const winner = resigningColor === 'white' ? 'black' : 'white';

  const saved = await redis.eval(RESIGN_SCRIPT, 1, gameKey(gameId), winner, String(now), String(TTL));
  return saved === 1;
}

export interface AvailableGame {
  game_id: string;
  created_at: number;
}

export async function getAvailableGames(): Promise<AvailableGame[]> {
  // Most recent first; games that were joined or expired drop off the list.
  return available.list(async (gameId, openedAt) => {
    const game = await getGame(gameId);
    return game && game.status === 'waiting' ? { game_id: gameId, created_at: openedAt } : null;
  });
}
