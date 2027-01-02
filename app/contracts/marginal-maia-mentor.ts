import { z } from 'zod';
import { LIMITS } from '~/features/marginal-maia-mentor/lib/types';
import { data, endpoint, epochMs, failure, feature, named, tooMany } from './define';

export const SOURCES = ['lichess', 'chesscom'] as const;
export const SPEEDS = ['bullet', 'blitz', 'rapid', 'classical', 'correspondence', 'unknown'] as const;

export const ID_RE = /^[A-Za-z0-9_-]{12}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;
const USERNAME_RE = /^[A-Za-z0-9_.-]{1,40}$/;
const UCI_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
/** A card's id: its game's id and the ply. */
export const CARD_ID_RE = /^[A-Za-z0-9_-]{1,40}-\d{1,4}$/;
const SAN_RE = /^[A-Za-z0-9+#=\-x]{2,10}$/;
// Shape only: six fields, piece placement of 8 ranks.
const FEN_RE = /^([pnbrqkPNBRQK1-8]{1,8}\/){7}[pnbrqkPNBRQK1-8]{1,8} [wb] (-|[KQkq]{1,4}) (-|[a-h][36]) \d+ \d+$/;
const MAX_MS = 9_999_999_999_999;

/** Most bytes a deck request may carry: a full deck is ~400 KB stored. */
export const MAX_BODY_BYTES = 1024 * 1024;

export const GameSource = z.enum(SOURCES);
export type GameSource = z.infer<typeof GameSource>;
export const Speed = z.enum(SPEEDS);
export type Speed = z.infer<typeof Speed>;

export const deckId = (error: string) =>
  z.string({ error }).regex(ID_RE, { error }).describe('12 url-safe base64 characters.');
export const EditToken = z
  .string()
  .regex(TOKEN_RE)
  .describe('The secret `POST` returned: 32 url-safe base64 characters. Only its SHA-256 is stored.');

// Stored shapes are validated leniently on read so tightening write rules won't break old decks.

const CardMove = z.object({ uci: z.string(), san: z.string() });
export type CardMove = z.infer<typeof CardMove>;

export const DrillCard = named(
  'MdDrillCard',
  z.object({
    id: z.string().describe('`{gameId}-{ply}`; unique within a deck.'),
    fen: z.string().describe('The position before the user’s move; the user is to move.'),
    ply: z.number().int(),
    color: z.enum(['w', 'b']),
    played: CardMove.describe('The user’s move.'),
    target: CardMove.extend({ prob: z.number().describe('Maia’s probability for it, 0–1.') }).describe(
      'Maia’s move at the target rating.',
    ),
    evalPlayed: z.number().int().describe('Stockfish, centipawns from the mover’s side, clamped to ±1000.'),
    evalTarget: z.number().int(),
    userElo: z.number().int(),
    targetElo: z.number().int(),
    oppElo: z.number().int(),
    opponent: z.string(),
    gameUrl: z.string().optional(),
    playedAt: epochMs().optional(),
    speed: Speed,
  }),
  'A position where Maia, a little stronger than the user, would have played differently.',
);
export type DrillCard = z.infer<typeof DrillCard>;

export const AnalysisSettings = named(
  'MdAnalysisSettings',
  z.object({
    delta: z.number().int().describe('Rating points added to the user’s rating to get Maia’s.'),
    thresholdWin: z
      .number()
      .int()
      .optional()
      .describe('Win-chance points the user’s move must give up against Maia’s to count as an error.'),
    thresholdCp: z
      .number()
      .int()
      .optional()
      .describe('The older rule, in centipawns. A deck has this or `thresholdWin`, never both.'),
    alsoGoodWin: z
      .number()
      .int()
      .optional()
      .describe('In a drill, a move this close to Maia’s in win chance also counts.'),
    depth: z.number().int().describe('Stockfish search depth.'),
    skipMoves: z.number().int().describe('User moves before this move number are skipped.'),
    skipLost: z.boolean().optional().describe('Errors made when already lost were left out (centipawn decks).'),
  }),
);
export type AnalysisSettings = z.infer<typeof AnalysisSettings>;

export const DeckStats = named(
  'MdDeckStats',
  z.object({
    games: z.number().int(),
    positions: z.number().int(),
    disagreements: z.number().int(),
    lost: z.number().int().optional().describe('Errors left out because the position was already lost.'),
  }),
);
export type DeckStats = z.infer<typeof DeckStats>;

export const Deck = named(
  'MdDeck',
  z.looseObject({
    v: z.literal(1),
    source: GameSource,
    username: z.string().describe('Lower-cased.'),
    settings: AnalysisSettings,
    stats: DeckStats,
    cards: z.array(DrillCard).describe('Biggest misses first.'),
    createdAt: z.string().describe('ISO-8601.'),
    updatedAt: z.string().optional().describe('ISO-8601; when games were last added.'),
    favorite: z.boolean().optional(),
    excludeBullet: z.boolean().optional().describe('Bullet was left out; adding games does the same.'),
    newestGameAt: epochMs('when the newest analyzed game was played. Adding games fetches only later ones.').optional(),
  }),
);
export type Deck = z.infer<typeof Deck>;

export const DeckSummary = named(
  'MdDeckSummary',
  z.object({
    id: z.string(),
    username: z.string(),
    source: GameSource,
    settings: AnalysisSettings,
    stats: DeckStats,
    cardCount: z.number().int(),
    createdAt: z.string(),
    completed: z.number().int().optional().describe('Cards completed so far. Added by the listing, not stored.'),
  }),
  'A favorite deck without its cards.',
);
export type DeckSummary = z.infer<typeof DeckSummary>;

// Request schemas collapse field errors to one message per section since the form prevents invalid values.

const int = (min: number, max: number, error: string) =>
  z.number({ error }).int({ error }).min(min, { error }).max(max, { error });
const range = (limit: { min: number; max: number }, error: string) => int(limit.min, limit.max, error);

const CARD = 'A card is malformed.';
const move = z.object(
  {
    uci: z.string({ error: CARD }).regex(UCI_RE, { error: CARD }),
    san: z.string({ error: CARD }).regex(SAN_RE, { error: CARD }),
  },
  { error: CARD },
);
const NewCard = z.object(
  {
    id: z.string({ error: CARD }).regex(CARD_ID_RE, { error: CARD }),
    fen: z.string({ error: CARD }).regex(FEN_RE, { error: CARD }),
    ply: int(0, 2000, CARD),
    color: z.enum(['w', 'b'], { error: CARD }),
    played: move,
    target: move.extend({ prob: z.number({ error: CARD }).min(0, { error: CARD }).max(1, { error: CARD }) }),
    evalPlayed: int(-1000, 1000, CARD),
    evalTarget: int(-1000, 1000, CARD),
    userElo: int(0, 4000, CARD),
    targetElo: int(0, 4000, CARD),
    oppElo: int(0, 4000, CARD),
    opponent: z.string({ error: CARD }).max(60, { error: CARD }),
    gameUrl: z
      .string({ error: CARD })
      .regex(/^https:\/\/[^\s]{1,200}$/, { error: CARD })
      .optional(),
    playedAt: int(0, MAX_MS, CARD).optional(),
    speed: z.enum(SPEEDS, { error: CARD }),
  },
  { error: CARD },
);

const cards = (min: 0 | 1) =>
  z
    .array(NewCard, { error: 'A deck needs at least one card.' })
    .min(min, { error: 'A deck needs at least one card.' })
    .max(LIMITS.cardsPerDeck, { error: `A deck holds at most ${LIMITS.cardsPerDeck} cards.` })
    .refine((list) => new Set(list.map((card) => card.id)).size === list.length, { error: 'Duplicate card id.' })
    .describe('Ids unique.');

const SETTINGS = 'Settings are out of range.';
const NewSettings = z
  .object(
    {
      delta: range(LIMITS.delta, SETTINGS),
      thresholdWin: range(LIMITS.thresholdWin, SETTINGS).optional(),
      thresholdCp: range(LIMITS.thresholdCp, SETTINGS).optional(),
      alsoGoodWin: range(LIMITS.alsoGoodWin, SETTINGS).optional(),
      depth: range(LIMITS.depth, SETTINGS),
      skipMoves: range(LIMITS.skipMoves, SETTINGS),
      skipLost: z.boolean({ error: SETTINGS }).optional(),
    },
    { error: SETTINGS },
  )
  .refine((s) => (s.thresholdWin === undefined) !== (s.thresholdCp === undefined), { error: SETTINGS })
  .describe('Exactly one of `thresholdWin` and `thresholdCp`.');

const STATS = 'Malformed stats.';
const NewStats = z.object(
  {
    games: int(0, 10_000, STATS),
    positions: int(0, 1_000_000, STATS),
    disagreements: int(0, 1_000_000, STATS),
    lost: int(0, 1_000_000, STATS).optional(),
  },
  { error: STATS },
);

const newestGameAt = int(0, MAX_MS, 'Malformed "newestGameAt".').optional().describe('ms since the epoch.');

/** A deck to save. Rebuilt field by field, so unknown keys never reach Redis. */
export const NewDeck = z.object(
  {
    source: z.enum(SOURCES, { error: 'Unknown game source.' }),
    username: z
      .string({ error: 'Username must be 1–40 letters, digits, or _ . -' })
      .trim()
      .regex(USERNAME_RE, { error: 'Username must be 1–40 letters, digits, or _ . -' })
      .toLowerCase()
      .describe('Stored trimmed and lower-cased: Lichess and Chess.com names ignore case.'),
    settings: NewSettings,
    stats: NewStats,
    excludeBullet: z.boolean({ error: '"excludeBullet" must be true or false.' }).optional(),
    newestGameAt,
    cards: cards(1),
  },
  { error: 'Body must be an object.' },
);
export type NewDeck = z.output<typeof NewDeck>;

/** New games' worth of cards for a deck. No cards is fine: the new games may have had no errors. */
export const DeckAddition = z.object(
  { stats: NewStats, newestGameAt, cards: cards(0) },
  { error: 'Body must be an object.' },
);
export type DeckAddition = z.output<typeof DeckAddition>;

const GONE = 'No deck has that id (it expired or never existed).';
const BODY_NOTE = `Bodies over ${MAX_BODY_BYTES / 1024 / 1024} MB answer 413 before they're parsed.`;

export const saveDeck = endpoint({
  method: 'POST',
  path: '/api/marginal-maia-mentor/decks',
  summary: 'Save a deck the browser built. It expires after 30 days unless it’s made a favorite.',
  body: NewDeck,
  rateLimits: [{ max: 20, windowSeconds: 3600 }],
  notes: [BODY_NOTE],
  responses: {
    201: {
      description: 'Saved.',
      schema: z.object({ id: z.string(), editToken: z.string().describe('Shown once. Keep it to change the deck.') }),
    },
    400: failure('Not JSON, or a deck that breaks a rule.'),
    413: failure('The body is too large.'),
    429: tooMany(),
    503: failure('Redis failed.'),
  },
});

export const readDecks = endpoint({
  method: 'GET',
  path: '/api/marginal-maia-mentor/decks',
  summary: 'With `id`, one deck and its progress. Without, the favorites list, newest favorite first.',
  query: z.object({ id: deckId('Malformed id.').optional() }),
  rateLimits: [{ max: 120, windowSeconds: 60, per: 'client IP, shared with `GET /api/marginal-maia-mentor/progress`' }],
  cache: 'no-store',
  notes: ['A malformed id is rejected before the rate limit.'],
  responses: {
    200: {
      description: 'The deck, or the favorites.',
      schema: z.union([
        z.object({ deck: Deck, completed: z.array(z.string()).describe('Completed card ids.') }),
        z.object({
          decks: z.array(DeckSummary).describe('At most 50, each with `completed`, capped at its card count.'),
        }),
      ]),
    },
    400: failure('A malformed id.'),
    404: failure(GONE),
    429: tooMany(),
    503: failure('Redis failed.'),
  },
});

export const favoriteDeck = endpoint({
  method: 'PUT',
  path: '/api/marginal-maia-mentor/decks',
  summary:
    'Make a deck a favorite, or stop. Favorites never expire and are listed for everyone; past 50, the oldest goes back to expiring.',
  body: z.object({
    id: deckId('Missing or malformed id.'),
    editToken: EditToken,
    favorite: z.boolean({ error: '"favorite" must be true or false.' }),
  }),
  auth: 'The deck’s `editToken`.',
  rateLimits: [{ max: 60, windowSeconds: 3600 }],
  notes: [BODY_NOTE, 'A malformed token and a wrong one get the same 403.'],
  responses: {
    200: { description: 'Done.', schema: z.object({ id: z.string(), favorite: z.boolean() }) },
    400: failure('Not JSON, a bad id or a missing `favorite`.'),
    403: failure('The token doesn’t match.'),
    404: failure(GONE),
    413: failure('The body is too large.'),
    429: tooMany(),
    503: failure('Redis failed.'),
  },
});

export const addToDeck = endpoint({
  method: 'PATCH',
  path: '/api/marginal-maia-mentor/decks',
  summary:
    'Add newer games’ cards to a deck. The server merges, so a stale client can’t drop cards; past 1,000 the smallest misses go.',
  body: DeckAddition.extend({
    id: deckId('Missing or malformed id.'),
    editToken: z.string().optional().describe('Needed unless the deck is a favorite: anyone may add to one.'),
  }),
  auth: 'The deck’s `editToken`, unless it’s a favorite.',
  rateLimits: [{ max: 20, windowSeconds: 3600 }],
  notes: [BODY_NOTE, 'Adding resets an unfavorited deck’s 30 days.'],
  responses: {
    200: {
      description: 'Merged.',
      schema: z.object({
        added: z.number().int().describe('New cards that made it in.'),
        cardCount: z.number().int(),
        newestGameAt: epochMs().optional(),
      }),
    },
    400: failure('Not JSON, a bad id, or cards that break a rule.'),
    403: failure('Not a favorite, and the token is missing or doesn’t match.'),
    404: failure(GONE),
    413: failure('The body is too large.'),
    429: tooMany(),
    503: failure('Redis failed.'),
  },
});

const progressQuery = z.object({ deck: deckId('Missing or malformed deck id.') });
const Completed = z.object({ completed: z.array(z.string()).describe('Every completed card id.') });

export const readProgress = endpoint({
  method: 'GET',
  path: '/api/marginal-maia-mentor/progress',
  summary: 'The cards completed on a deck, by anyone drilling it.',
  query: progressQuery,
  rateLimits: [{ max: 120, windowSeconds: 60, per: 'client IP, shared with `GET /api/marginal-maia-mentor/decks`' }],
  cache: 'no-store',
  responses: {
    200: { description: 'The completed ids.', schema: Completed },
    400: failure('A missing or malformed deck id.'),
    404: failure(GONE),
    429: tooMany(),
    503: failure('Redis failed.'),
  },
});

export const markProgress = endpoint({
  method: 'POST',
  path: '/api/marginal-maia-mentor/progress',
  summary: 'Mark cards completed. A completion stands until a reset; nothing un-completes a card.',
  body: z.object(
    {
      deck: deckId('Missing or malformed deck id.'),
      completed: z
        .array(
          z.string({ error: '"completed" must be a list of card ids.' }).regex(CARD_ID_RE, {
            error: '"completed" must be a list of card ids.',
          }),
          { error: '"completed" must be a list of card ids.' },
        )
        .min(1, { error: '"completed" must be a list of card ids.' })
        .max(LIMITS.cardsPerDeck, { error: '"completed" must be a list of card ids.' })
        .transform((ids) => [...new Set(ids)])
        .describe('Card ids; duplicates are ignored.'),
    },
    { error: 'Body must be an object.' },
  ),
  rateLimits: [{ max: 240, windowSeconds: 600 }],
  cache: 'no-store',
  responses: {
    200: { description: 'Every completed id, these included.', schema: Completed },
    400: failure('Not JSON, a bad deck id, or a bad list.'),
    404: failure(GONE),
    409: failure('The deck already holds 2,000 completed ids. Reset it to start again.'),
    429: tooMany(),
    503: failure('Redis failed.'),
  },
});

export const resetProgress = endpoint({
  method: 'DELETE',
  path: '/api/marginal-maia-mentor/progress',
  summary: 'Clear a deck’s progress, for everyone drilling it.',
  query: progressQuery,
  rateLimits: [{ max: 20, windowSeconds: 3600 }],
  cache: 'no-store',
  responses: {
    200: { description: 'Cleared.', schema: z.object({ completed: z.array(z.string()).max(0) }) },
    400: failure('A missing or malformed deck id.'),
    404: failure(GONE),
    429: tooMany(),
    503: failure('Redis failed.'),
  },
});

export const marginalMaiaMentor = feature({
  id: 'marginal-maia-mentor',
  title: 'Marginal Maia Mentor',
  page: '/marginal-maia-mentor',
  doc: 'docs/marginal-maia-mentor.md',
  endpoints: [saveDeck, readDecks, favoriteDeck, addToDeck, readProgress, markProgress, resetProgress],
  data: [
    data({
      id: 'marginal-maia-mentor-deck',
      title: 'Deck',
      store: 'redis',
      location: 'maiaDrills:deck:{id}',
      format: 'JSON string, up to ~400 KB',
      producer: '`POST`, `PUT` and `PATCH /api/marginal-maia-mentor/decks`',
      consumers: '`GET /api/marginal-maia-mentor/decks`',
      ttl: '30 days, reset by adding games; none while a favorite.',
      schema: Deck,
    }),
    data({
      id: 'marginal-maia-mentor-edit',
      title: 'Edit token',
      store: 'redis',
      location: 'maiaDrills:edit:{id}',
      format: 'string: hex SHA-256 of the edit token, compared in constant time',
      producer: '`POST /api/marginal-maia-mentor/decks`',
      consumers: '`PUT` and `PATCH /api/marginal-maia-mentor/decks`',
      ttl: 'The deck’s.',
    }),
    data({
      id: 'marginal-maia-mentor-progress',
      title: 'Progress',
      store: 'redis',
      location: 'maiaDrills:progress:{id}',
      format: 'hash: card id → ms since the epoch it was first completed (HSETNX); at most 2,000 fields',
      producer: '`POST` and `DELETE /api/marginal-maia-mentor/progress`',
      consumers: '`GET /api/marginal-maia-mentor/progress` and `/api/marginal-maia-mentor/decks`',
      ttl: 'The deck’s.',
    }),
    data({
      id: 'marginal-maia-mentor-favorites',
      title: 'Favorites',
      store: 'redis',
      location: 'maiaDrills:favorites',
      format: 'sorted set: deck id scored by ms since the epoch it was favorited; at most 50',
      producer: '`PUT /api/marginal-maia-mentor/decks`',
      consumers: '`GET /api/marginal-maia-mentor/decks`',
      notes: ['An id whose deck is gone is removed as the listing finds it.'],
    }),
    data({
      id: 'marginal-maia-mentor-favorite-summaries',
      title: 'Favorite summaries',
      store: 'redis',
      location: 'maiaDrills:favoriteSummaries',
      format: 'hash: deck id → JSON summary, so the list doesn’t read whole decks',
      producer: '`PUT` and `PATCH /api/marginal-maia-mentor/decks`; the listing backfills a missing one',
      consumers: '`GET /api/marginal-maia-mentor/decks`',
      schema: DeckSummary.omit({ completed: true }),
    }),
  ],
});
