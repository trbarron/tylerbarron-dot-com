import { z } from 'zod';
import { GAME_ID_RE, GamePhase, PLAYER_ID_RE, SEATS } from '~/features/collaborative-checkmate/lib/types';
import { MAIA_ELO_RANGE } from '~/utils/chess/maia/build';
import { data, endpoint, epochMs, failure, feature, named, tooMany } from './define';

/** Game codes are typed by players; they're matched case-insensitively. */
export const gameCode = (error = 'Bad game code.') =>
  z
    .string({ error })
    .transform((raw) => raw.trim().toLowerCase())
    .pipe(z.string().regex(GAME_ID_RE, { error }))
    .describe(`Up to 32 letters, digits, - or _; case is ignored. ${GAME_ID_RE}`);

export const playerName = (error = 'Bad username.') =>
  z
    .string({ error })
    .transform((raw) => raw.trim())
    .pipe(z.string().regex(PLAYER_ID_RE, { error }))
    .describe(`The username: up to 24 letters, digits, ., - or _. ${PLAYER_ID_RE}`);

const Seat = named(
  'CcSeatKey',
  z.enum(SEATS),
  'Team 1 plays white: t1p1, t1p2. Team 2 plays black: t2p1, t2p2; those stay empty in a game against Maia.',
);

const Elo = z.number().int().min(MAIA_ELO_RANGE.min).max(MAIA_ELO_RANGE.max);
const GameElo = Elo.nullable().describe('Maia’s rating when it plays Black; null in a four-player game.');

const Uci = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/);

export const PlayerAction = named(
  'CcPlayerAction',
  z.discriminatedUnion('type', [
    z.object({ type: z.literal('take_seat'), seat: Seat }),
    z.object({ type: z.literal('ready') }),
    z.object({ type: z.literal('not_ready') }),
    z.object({ type: z.literal('submit_move'), move: Uci.describe('UCI, e.g. "e2e4".') }),
    z.object({ type: z.literal('lock_in') }),
  ]),
  "Something a player does. The server checks it against the game's rules.",
);
export type PlayerAction = z.infer<typeof PlayerAction>;

const PublicSeat = named(
  'CcPublicSeat',
  z.object({
    player: z.string().nullable(),
    ready: z.boolean(),
    submitted: z.boolean().describe('Has a move in for the current turn. Teammates see that, never which move.'),
    lockedIn: z.boolean(),
  }),
);

const GameResult = z.object({
  winner: z.enum(['white', 'black']).nullable(),
  reason: z.enum(['checkmate', 'stalemate', 'draw']),
});

export const PublicGame = named(
  'CcPublicGame',
  z.object({
    id: z.string(),
    elo: GameElo,
    phase: z.enum(GamePhase),
    fen: z.string(),
    lastMove: z.string().nullable().describe('UCI.'),
    deadline: epochMs('server clock when the current selection ends; compare with serverNow.').nullable(),
    serverNow: epochMs(),
    seats: z.record(Seat, PublicSeat),
    yourSeat: Seat.nullable(),
    yourSelection: z.string().nullable().describe('Your own pending move for this turn (UCI).'),
    moveCount: z.number().int(),
    result: GameResult.nullable(),
    log: z.array(
      z.object({ at: epochMs(), type: z.enum(['system', 'move', 'engine', 'game_over']), message: z.string() }),
    ),
  }),
  'Everything a player may see of a game.',
);
export type PublicGame = z.infer<typeof PublicGame>;

const SeatedPlayer = {
  gameId: gameCode('Use a game code and username of letters, numbers, - or _.'),
  playerId: playerName('Use a game code and username of letters, numbers, - or _.'),
};

export const join = endpoint({
  method: 'POST',
  path: '/api/collaborative-checkmate/join',
  summary: 'Open a game, creating it if the code is new, and take the first free seat. A full game just watches.',
  body: z.object({
    ...SeatedPlayer,
    isPrivate: z.unknown().optional().describe('Exactly `true` keeps a new game out of the lobby.'),
    elo: Elo.optional().describe('Makes a new game two players against Maia at this rating; four players without it.'),
  }),
  rateLimits: [{ max: 60, windowSeconds: 3600 }],
  cache: 'no-store',
  responses: {
    200: { description: 'The game, as this player sees it.', schema: PublicGame },
    400: failure('A bad code or username.'),
    429: tooMany(),
    500: failure('Redis failed.'),
  },
});

export const state = endpoint({
  method: 'GET',
  path: '/api/collaborative-checkmate/state',
  summary: 'The poll, every 500 ms. Also how turns end: a due transition happens on the first poll after it.',
  query: z.object({
    gameId: gameCode(),
    playerId: playerName()
      .optional()
      .catch(undefined)
      .describe('The asker: up to 24 letters, digits, ., - or _. A malformed name watches instead of failing.'),
  }),
  cache: 'no-store',
  notes: ['A seated player who stops polling for 30 seconds gives up the seat.'],
  responses: {
    200: { description: 'The game, as this player sees it.', schema: PublicGame },
    400: failure('A bad game code.'),
    404: failure('No such game (games expire after a day).'),
    500: failure('Redis failed.'),
  },
});

export const action = endpoint({
  method: 'POST',
  path: '/api/collaborative-checkmate/action',
  summary: 'Take a seat, ready up, submit or lock in a move.',
  body: z.object({
    gameId: gameCode('Bad request.'),
    playerId: playerName('Bad request.'),
    action: PlayerAction,
  }),
  cache: 'no-store',
  responses: {
    200: {
      description: 'The state after the action. A refused action still answers 200, with `error` saying why.',
      schema: z.object({ game: PublicGame, error: z.string().optional() }),
    },
    400: failure('A malformed request.'),
    404: failure('No such game.'),
    500: failure('Redis failed.'),
  },
});

const LobbyGame = z.object({
  gameId: z.string(),
  createdAt: epochMs(),
  occupiedSeats: z.number().int().min(0).max(4),
  elo: GameElo,
});
export type LobbyGame = z.infer<typeof LobbyGame>;

export const available = endpoint({
  method: 'GET',
  path: '/api/collaborative-checkmate/available',
  summary: 'Public games still open to join, newest first.',
  cache: 'no-store',
  responses: {
    200: { description: 'The lobby.', schema: z.object({ games: z.array(LobbyGame) }) },
    500: failure('Redis failed.'),
  },
});

export const collaborativeCheckmate = feature({
  id: 'collaborative-checkmate',
  title: 'Collaborative Checkmate',
  page: '/collaborative-checkmate',
  doc: 'docs/collaborative-checkmate.md',
  endpoints: [join, state, action, available],
  data: [
    data({
      id: 'collaborative-checkmate-game',
      title: 'Game',
      store: 'redis',
      location: 'collaborativeCheckmate:game:{id}',
      format:
        'hash: `data` (the game as JSON, `Game` in features/collaborative-checkmate/lib/rules.ts) and `version` (a counter for compare-and-set)',
      notes: [
        'Writers hold `collaborativeCheckmate:lock:{id}` (a token set with NX and a short expiry) while they update.',
      ],
      producer: 'The API routes.',
      consumers: 'The API routes.',
      ttl: '24 hours, renewed on each write',
    }),
    data({
      id: 'collaborative-checkmate-seen',
      title: 'Presence',
      store: 'redis',
      location: 'collaborativeCheckmate:seen:{id}',
      format: 'hash: username → ms time of their last poll',
      producer: 'Every poll and action.',
      consumers: 'The rules, which free the seat of a player silent for 30 seconds.',
      ttl: '24 hours',
    }),
    data({
      id: 'collaborative-checkmate-lobby',
      title: 'Lobby',
      store: 'redis',
      location: 'collaborativeCheckmate:open',
      format: 'sorted set: game id scored by the ms time it opened',
      producer: 'join, for a new public game.',
      consumers: '`GET /api/collaborative-checkmate/available`',
      ttl: 'Entries older than the lobby window are dropped on read',
    }),
    data({
      id: 'collaborative-checkmate-stats',
      title: 'Stats',
      store: 'redis',
      location: 'collaborativeCheckmate:stats',
      format:
        'hash of counters: games_started, games_finished, white_wins, black_wins, maia_wins, maia_losses, draws, moves, same_moves, judged_moves',
      producer: 'The API routes, when a game starts and when it ends.',
      consumers: 'Nothing on the site yet.',
    }),
    data({
      id: 'collaborative-checkmate-finished',
      title: 'Finished games',
      store: 'redis',
      location: 'collaborativeCheckmate:finished',
      format: 'list of JSON strings, newest first, trimmed to the latest 200',
      producer: 'The API routes, when a game ends.',
      consumers: 'Nothing on the site yet.',
      schema: z.object({
        id: z.string(),
        elo: GameElo,
        endedAt: epochMs(),
        startedAt: epochMs(),
        result: GameResult,
        moves: z.number().int(),
        sameMoves: z.object({ t1: z.number().int(), t2: z.number().int() }),
        judgedMoves: z.number().int(),
        players: z.record(Seat, z.string().nullable()),
      }),
    }),
  ],
});
