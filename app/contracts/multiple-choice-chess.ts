import { z } from 'zod';
import { ApiError, data, endpoint, epochMs, failure, feature, named, tooMany } from './define';

const Color = named('McColor', z.enum(['white', 'black']), 'A side of the board.');

/** Normalizes game codes to lowercase; `error` sets the 400 message. */
export const gameId = (error = 'Invalid game code', { allowEmpty = false } = {}) =>
  z
    .string({ error })
    .transform((id) => id.toLowerCase().trim())
    .pipe(z.string().regex(allowEmpty ? /^[a-z0-9]{0,12}$/ : /^[a-z0-9]{1,12}$/, { error }))
    .describe('1–12 letters or digits. Case and surrounding spaces are ignored.');

/** Ranks a move can be worth: 1, 2, 4 or 6 by the mover's engine, 0 when it had no engine. */
export const MOVE_RANKS = [0, 1, 2, 4, 6] as const;

export const GameRecord = named(
  'McGameRecord',
  z.object({
    fen: z.string(),
    turn: Color,
    white_id: z.string(),
    black_id: z.string().describe('Empty until someone joins.'),
    white_score: z.number(),
    black_score: z.number(),
    white_moves: z.number().int(),
    black_moves: z.number().int(),
    white_rank_1: z.number().int(),
    white_rank_2: z.number().int(),
    white_rank_4: z.number().int(),
    white_rank_6: z.number().int(),
    black_rank_1: z.number().int(),
    black_rank_2: z.number().int(),
    black_rank_4: z.number().int(),
    black_rank_6: z.number().int(),
    status: z.enum(['waiting', 'active', 'complete']),
    result: z.enum(['white', 'black', 'draw', '']),
    result_reason: z
      .string()
      .describe(
        'checkmate, stalemate, insufficient_material, repetition, fifty_moves, resignation, abandonment, or empty.',
      ),
    last_move: z.string().describe('UCI, empty before the first move.'),
    last_move_rank: z.number().int(),
    last_move_choices: z.string().describe('JSON array of the UCI moves that were offered.'),
    positions: z
      .array(z.string())
      .describe('Positions since the last capture or pawn move, to spot a repetition. A JSON array in Redis.'),
    created_at: epochMs(),
    last_updated: epochMs(),
    white_last_seen: epochMs('0 = never.'),
    black_last_seen: epochMs('0 = never (the seat is still empty).'),
  }),
  'A game as stored. Hash fields are strings in Redis; getGame() turns the numbers back into numbers.',
);
export type GameRecord = z.infer<typeof GameRecord>;

export const PublicGame = named(
  'McPublicGame',
  GameRecord.omit({ white_id: true, black_id: true, positions: true }).extend({
    you: Color.nullable().describe('Which side the asking player is; null for a spectator.'),
  }),
  'What a client may see of a game: the player ids never leave the server, and it has no use for past positions.',
);
export type PublicGame = z.infer<typeof PublicGame>;

const Seat = (color: 'white' | 'black') =>
  z.object({
    game_id: z.string(),
    player_id: z.string().describe('Keep it: it proves which side is moving.'),
    color: z.literal(color),
    state: PublicGame,
  });

const Missing = 'Missing required fields';
const Malformed = 'Malformed move';
const Uci = z.string({ error: Malformed }).regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/, { error: Malformed });
const moveError = (issue: { input?: unknown }) =>
  issue.input === undefined || issue.input === null || issue.input === '' ? Missing : Malformed;

const PlayerAction = z.object({
  game_id: gameId(Missing),
  player_id: z
    .string({ error: Missing })
    .min(1, { error: Missing })
    .describe('The secret `player_id` returned by create or join.'),
});

export const state = endpoint({
  method: 'GET',
  path: '/api/multiple-choice-chess/state',
  summary: "A game's public state; polled about every second. Also marks the asking player as present.",
  query: z.object({
    gameId: gameId('gameId required'),
    playerId: z.string().optional().describe("The asker's player id; omit to watch."),
  }),
  cache: 'no-store',
  notes: [
    "With a player id, refreshes that player's last-seen time at most every 3 s, so the opponent can claim a win after 90 s of silence.",
  ],
  responses: {
    200: { description: 'The game.', schema: PublicGame },
    400: failure('No usable gameId.'),
    404: failure('No such game (it may have expired after 24 hours).'),
    500: failure('Redis failed.'),
  },
});

export const create = endpoint({
  method: 'POST',
  path: '/api/multiple-choice-chess/create',
  summary: 'Start a game and take white. It waits in the lobby until someone joins.',
  rateLimits: [{ max: 20, windowSeconds: 3600 }],
  responses: {
    200: { description: 'The new game.', schema: Seat('white') },
    429: tooMany(),
    500: failure('Redis failed.'),
  },
});

export const join = endpoint({
  method: 'POST',
  path: '/api/multiple-choice-chess/join',
  summary: 'Take black in a game by code, or in the newest waiting game when no code is given.',
  body: z.object({
    game_id: gameId('Game not found', { allowEmpty: true })
      .nullish()
      .describe('Omit, or leave empty, for a quick match.'),
  }),
  notes: ['A body that is missing or not JSON is a quick match.'],
  responses: {
    200: { description: 'Seated as black.', schema: Seat('black') },
    404: failure('No game with that code, or nothing waiting for a quick match.'),
    409: failure('The game already started or ended.'),
    500: failure('Redis failed.'),
  },
});

export const move = endpoint({
  method: 'POST',
  path: '/api/multiple-choice-chess/move',
  summary: 'Play one of the offered moves on your turn.',
  auth: '`player_id` must hold the side to move.',
  body: z
    .object({
      game_id: gameId(Missing),
      player_id: z.string({ error: moveError }).min(1, { error: Missing }),
      move: z.string({ error: moveError }).min(1, { error: Missing }).describe('UCI, e.g. "e2e4"; one of `choices`.'),
      rank: z
        .literal(MOVE_RANKS, { error: moveError })
        .describe(
          "1, 2, 4 or 6: where the mover's own engine ranked the move (taken on trust), or 0 without an engine.",
        ),
      choices: z
        .array(Uci, { error: moveError })
        .max(4, { error: Malformed })
        .describe('The UCI moves that were offered: four, fewer in a cramped position.'),
    })
    .refine((b) => b.choices.includes(b.move), { error: Malformed, path: ['move'] }),
  responses: {
    200: {
      description: 'Saved.',
      schema: z.object({
        ok: z.literal(true),
        status: z.enum(['active', 'complete']),
        result: z.enum(['white', 'black', 'draw', '']),
        result_reason: z.string(),
      }),
    },
    400: failure('Missing or malformed fields, or an illegal move.'),
    403: failure('Not a player in this game.'),
    404: failure('No such game.'),
    409: failure('Not active, not your turn, or the game moved on since you loaded it.'),
    500: failure('Redis failed.'),
  },
});

export const resign = endpoint({
  method: 'POST',
  path: '/api/multiple-choice-chess/resign',
  summary: 'Resign an active game.',
  auth: '`player_id` must be one of the two players.',
  body: PlayerAction,
  responses: {
    200: { description: 'Resigned.', schema: z.object({ ok: z.literal(true) }) },
    400: failure('Missing fields.'),
    403: failure('Not a player in this game.'),
    404: failure('No such game.'),
    409: failure('The game is not active.'),
    500: failure('Redis failed.'),
  },
});

export const claimWin = endpoint({
  method: 'POST',
  path: '/api/multiple-choice-chess/claim-win',
  summary: 'Win an active game whose opponent has not polled for 90 seconds.',
  auth: '`player_id` must be one of the two players.',
  body: PlayerAction,
  responses: {
    200: { description: 'Won by abandonment.', schema: z.object({ ok: z.literal(true) }) },
    400: failure('Missing fields.'),
    403: failure('Not a player in this game.'),
    404: failure('No such game.'),
    409: {
      description: 'Not active, or the opponent was seen too recently (then with `inactiveForMs`).',
      schema: ApiError.extend({ inactiveForMs: z.number().optional() }),
    },
    500: failure('Redis failed.'),
  },
});

const AvailableGame = z.object({ game_id: z.string(), created_at: epochMs() });
export type AvailableGame = z.infer<typeof AvailableGame>;

export const available = endpoint({
  method: 'GET',
  path: '/api/multiple-choice-chess/available',
  summary: 'Games waiting for a second player, newest first.',
  responses: {
    200: { description: 'The lobby.', schema: z.object({ games: z.array(AvailableGame) }) },
    500: failure('Redis failed.'),
  },
});

export const multipleChoiceChess = feature({
  id: 'multiple-choice-chess',
  title: 'Multiple Choice Chess',
  page: '/multiple-choice-chess',
  doc: 'docs/multiple-choice-chess.md',
  endpoints: [create, join, state, move, resign, claimWin, available],
  data: [
    data({
      id: 'multiple-choice-chess-game',
      title: 'Game',
      store: 'redis',
      location: 'multipleChoiceChess:game:{gameId}',
      format: 'hash',
      producer: 'The API routes (Lua scripts make join, move, resign and claim atomic).',
      consumers: 'The API routes.',
      ttl: '24 hours, renewed on each write',
      schema: GameRecord,
    }),
    data({
      id: 'multiple-choice-chess-lobby',
      title: 'Lobby',
      store: 'redis',
      location: 'multipleChoiceChess:available',
      format: 'sorted set: game id scored by the ms time it opened',
      producer: 'create adds; join and the lobby read remove games that filled or expired.',
      consumers: '`GET /api/multiple-choice-chess/available`',
      ttl: 'Entries older than 24 hours are dropped on read',
    }),
  ],
});
