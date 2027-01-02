import { randomInt, randomUUID } from 'node:crypto';
import { openGames } from '~/utils/multiplayer/open-games.server';
import { getRedisClient } from '~/utils/redis.server';
import {
  type AvailableGame,
  type GameRecord as GameState,
  type PublicGame as PublicGameState,
} from '~/contracts/multiple-choice-chess';

const PREFIX = 'multipleChoiceChess';
const TTL = 24 * 60 * 60;
/** A player can claim a win if their opponent's lastSeen is at least this old. */
export const ABANDONMENT_THRESHOLD_MS = 90_000;

export type { GameRecord as GameState, PublicGame as PublicGameState } from '~/contracts/multiple-choice-chess';

export function colorOf(game: GameState, playerId: string | null | undefined): 'white' | 'black' | null {
  if (!playerId) return null;
  if (game.whiteId === playerId) return 'white';
  if (game.blackId === playerId) return 'black';
  return null;
}

export function publicView(game: GameState, playerId: string | null | undefined): PublicGameState {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { whiteId, blackId, positions, ...rest } = game;
  return { ...rest, you: colorOf(game, playerId) };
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
    whiteId: data.whiteId,
    blackId: data.blackId,
    whiteScore: Number(data.whiteScore),
    blackScore: Number(data.blackScore),
    whiteMoves: Number(data.whiteMoves),
    blackMoves: Number(data.blackMoves),
    whiteRank1: Number(data.whiteRank1 ?? 0),
    whiteRank2: Number(data.whiteRank2 ?? 0),
    whiteRank4: Number(data.whiteRank4 ?? 0),
    whiteRank6: Number(data.whiteRank6 ?? 0),
    blackRank1: Number(data.blackRank1 ?? 0),
    blackRank2: Number(data.blackRank2 ?? 0),
    blackRank4: Number(data.blackRank4 ?? 0),
    blackRank6: Number(data.blackRank6 ?? 0),
    status: data.status as 'waiting' | 'active' | 'complete',
    result: data.result as 'white' | 'black' | 'draw' | '',
    resultReason: data.resultReason,
    lastMove: data.lastMove,
    lastMoveRank: Number(data.lastMoveRank),
    lastMoveChoices: data.lastMoveChoices,
    // Games started before positions were kept have none.
    positions: JSON.parse(data.positions ?? '[]') as string[],
    createdAt: Number(data.createdAt),
    lastUpdated: Number(data.lastUpdated),
    whiteLastSeen: Number(data.whiteLastSeen ?? 0),
    blackLastSeen: Number(data.blackLastSeen ?? 0),
  };
}

export async function createGame(gameId: string, playerId: string): Promise<GameState> {
  const redis = getRedisClient();
  const now = Date.now();

  const state: GameState = {
    fen: INITIAL_FEN,
    turn: 'white',
    whiteId: playerId,
    blackId: '',
    whiteScore: 0,
    blackScore: 0,
    whiteMoves: 0,
    blackMoves: 0,
    whiteRank1: 0,
    whiteRank2: 0,
    whiteRank4: 0,
    whiteRank6: 0,
    blackRank1: 0,
    blackRank2: 0,
    blackRank4: 0,
    blackRank6: 0,
    status: 'waiting',
    result: '',
    resultReason: '',
    lastMove: '',
    lastMoveRank: 0,
    lastMoveChoices: '[]',
    positions: [],
    createdAt: now,
    lastUpdated: now,
    whiteLastSeen: now,
    blackLastSeen: 0,
  };

  await redis.hset(gameKey(gameId), {
    fen: state.fen,
    turn: state.turn,
    whiteId: state.whiteId,
    blackId: state.blackId,
    whiteScore: '0',
    blackScore: '0',
    whiteMoves: '0',
    blackMoves: '0',
    whiteRank1: '0',
    whiteRank2: '0',
    whiteRank4: '0',
    whiteRank6: '0',
    blackRank1: '0',
    blackRank2: '0',
    blackRank4: '0',
    blackRank6: '0',
    status: state.status,
    result: '',
    resultReason: '',
    lastMove: '',
    lastMoveRank: '0',
    lastMoveChoices: '[]',
    positions: '[]',
    createdAt: String(now),
    lastUpdated: String(now),
    whiteLastSeen: String(now),
    blackLastSeen: '0',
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
redis.call('HSET', KEYS[1], 'blackId', ARGV[1], 'status', 'active', 'lastUpdated', ARGV[2], 'blackLastSeen', ARGV[2], 'whiteLastSeen', ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[3])
return 1`;

export async function joinGame(gameId: string, playerId: string): Promise<GameState | null> {
  const redis = getRedisClient();
  const now = Date.now();
  // whiteLastSeen is refreshed too: the creator is about to receive the join.
  const joined = await redis.eval(JOIN_SCRIPT, 1, gameKey(gameId), playerId, String(now), String(TTL));
  if (joined !== 1) return null;
  await available.remove(gameId);
  return getGame(gameId);
}

// Refresh a player's lastSeen only while the game exists and is not complete,
// so a late poll after expiry never creates a TTL-less zombie hash.
const TOUCH_SCRIPT = `
if redis.call('EXISTS', KEYS[1]) == 0 or redis.call('HGET', KEYS[1], 'status') == 'complete' then return 0 end
redis.call('HSET', KEYS[1], ARGV[1], ARGV[2])
return 1`;

// Mark a player as currently active. Called from the state poller so we can
// detect abandonment when a player stops polling.
export async function touchPlayer(gameId: string, color: 'white' | 'black'): Promise<void> {
  const redis = getRedisClient();
  const field = color === 'white' ? 'whiteLastSeen' : 'blackLastSeen';
  await redis.eval(TOUCH_SCRIPT, 1, gameKey(gameId), field, String(Date.now()));
}

// End a game by abandonment only if it is still active AND the opponent's
// lastSeen is still at or past the inactivity threshold, in one atomic step.
const CLAIM_WIN_SCRIPT = `
if redis.call('HGET', KEYS[1], 'status') ~= 'active' then return 0 end
local seen = tonumber(redis.call('HGET', KEYS[1], ARGV[1])) or 0
if seen == 0 or (tonumber(ARGV[2]) - seen) < tonumber(ARGV[3]) then return 0 end
redis.call('HSET', KEYS[1], 'status', 'complete', 'result', ARGV[4], 'resultReason', 'abandonment', 'lastUpdated', ARGV[2])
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
  const opponentSeenField = claimingColor === 'white' ? 'blackLastSeen' : 'whiteLastSeen';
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
  positions: string[];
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

  // Refresh the moving player's lastSeen atomically alongside the move so an
  // opponent's in-flight abandonment claim cannot beat a live move.
  const moverSeenField = update.turn === 'white' ? 'blackLastSeen' : 'whiteLastSeen';
  const fields: Record<string, string> = {
    fen: update.fen,
    turn: update.turn,
    lastMove: update.move,
    lastMoveRank: String(update.rank),
    lastMoveChoices: JSON.stringify(update.choices),
    positions: JSON.stringify(update.positions),
    whiteScore: String(update.whiteScore),
    blackScore: String(update.blackScore),
    whiteMoves: String(update.whiteMoves),
    blackMoves: String(update.blackMoves),
    whiteRank1: String(update.whiteRank1),
    whiteRank2: String(update.whiteRank2),
    whiteRank4: String(update.whiteRank4),
    whiteRank6: String(update.whiteRank6),
    blackRank1: String(update.blackRank1),
    blackRank2: String(update.blackRank2),
    blackRank4: String(update.blackRank4),
    blackRank6: String(update.blackRank6),
    status: update.status,
    result: update.result,
    resultReason: update.resultReason,
    lastUpdated: String(now),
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
redis.call('HSET', KEYS[1], 'status', 'complete', 'result', ARGV[1], 'resultReason', 'resignation', 'lastUpdated', ARGV[2])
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

export async function getAvailableGames(): Promise<AvailableGame[]> {
  // Most recent first; games that were joined or expired drop off the list.
  return available.list(async (gameId, openedAt) => {
    const game = await getGame(gameId);
    return game && game.status === 'waiting' ? { gameId, createdAt: openedAt } : null;
  });
}
