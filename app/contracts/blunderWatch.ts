import { z } from 'zod';
import { data, endpoint, epochMs, failure, feature, intParam, isoDate, named, tooMany } from './define';

const USERNAME_MESSAGE = 'Invalid username. Use 1–20 alphanumeric characters or underscores.';
export const Username = z
  .string({ error: USERNAME_MESSAGE })
  .regex(/^[a-zA-Z0-9_]{1,20}$/, { error: USERNAME_MESSAGE });

/**
 * The day's game as the pipeline stores it. `gameId` is `bw-<number>`; the blunder indices and
 * evals stay on the server (the API never sends them), except to the page's own loader.
 */
export const StoredGame = named(
  'BwStoredGame',
  z.object({
    gameId: z
      .string()
      .regex(/^bw-\d+$/)
      .describe('`bw-<game number>`.'),
    date: isoDate().optional().describe('The day it is for; the key says so too.'),
    whiteElo: z.number(),
    blackElo: z.number(),
    moves: z.array(z.string()).min(1).describe('SAN, one per ply.'),
    blunderIndices: z.array(z.number().int().nonnegative()).describe('0-based plies that were blunders.'),
    evals: z.array(z.number()).describe('Centipawns after each ply, White-positive.'),
    gameUrl: z.string().optional().describe('URL of the original Lichess game.'),
  }),
  'A daily game, as the curation pipeline writes it.',
);
export type StoredGame = z.infer<typeof StoredGame>;

export const PublicGame = named(
  'BwPublicGame',
  z.object({
    gameNumber: z.number().int(),
    date: isoDate().optional(),
    whiteElo: z.number(),
    blackElo: z.number(),
    moves: z.array(z.string()),
    blunderCount: z.number().int(),
    pacing: z.array(z.number().int()).describe('ms to show each ply before the next, at normal speed.'),
  }),
  'A daily game without its answers: which plies were blunders stays on the server.',
);

export const LeaderboardEntry = named(
  'BwLeaderboardEntry',
  z.object({
    rank: z.number().int().min(1),
    username: z.string(),
    score: z.number(),
    blundersCaught: z.number().int(),
    falsePositives: z.number().int(),
    timestamp: epochMs('when they submitted; 0 if unknown.'),
  }),
);
export type LeaderboardEntry = z.infer<typeof LeaderboardEntry>;

export const Flag = z.object({
  moveIndex: z.number().describe('The flagged ply.'),
  reactionTimeMs: z.number().describe('ms from the ply appearing to the flag.'),
});
export type Flag = z.infer<typeof Flag>;

const BlunderResult = z.object({
  moveIndex: z.number().int(),
  evalBefore: z.number(),
  evalAfter: z.number(),
  outcome: z.enum(['caught_fast', 'caught_medium', 'caught_slow', 'missed']),
  points: z.number(),
  reactionTimeMs: z.number().optional(),
});

export const ScoreResult = named(
  'BwScoreResult',
  z.object({
    totalScore: z.number(),
    blundersCaught: z.number().int(),
    blundersMissed: z.number().int(),
    falsePositives: z.number().int(),
    blunderResults: z.array(BlunderResult),
    resultEmoji: z.string().describe('One square per blunder, for sharing.'),
  }),
);
export type ScoreResult = z.infer<typeof ScoreResult>;

export const SubmitResponse = ScoreResult.extend({
  rank: z.number().int().min(1).nullable(),
  totalPlayers: z.number().int(),
});
export type SubmitResponse = z.infer<typeof SubmitResponse>;

/** What a submission stores, for the duplicate check and the leaderboard rows. */
export const Submission = named(
  'BwSubmission',
  z.object({
    username: z.string(),
    date: isoDate(),
    score: z.number(),
    blundersCaught: z.number().int(),
    blundersMissed: z.number().int(),
    falsePositives: z.number().int(),
    resultEmoji: z.string(),
    gameNumber: z.number().int(),
    timestamp: epochMs(),
  }),
);

export const game = endpoint({
  method: 'GET',
  path: '/api/blunderWatch/game',
  summary: 'The day’s game, without which plies were blunders.',
  query: z.object({ date: isoDate().optional().describe('Defaults to today (UTC).') }),
  cache: 'public, max-age=3600',
  responses: {
    200: { description: 'The game.', schema: PublicGame },
    400: failure('A bad date.'),
    404: failure('No game for that day.'),
    500: failure('Redis failed, or the stored game doesn’t fit `BwStoredGame`.'),
  },
});

export const submit = endpoint({
  method: 'POST',
  path: '/api/blunderWatch/submit',
  summary: 'Submit the day’s flags, once per name. The server scores them against the stored blunders.',
  body: z.object({
    username: Username,
    date: isoDate('Invalid date format.').optional().describe('Defaults to today (UTC); only today or yesterday.'),
    flags: z
      .array(z.unknown(), { error: 'flags must be an array.' })
      .describe('`Flag`s. Ones out of range are dropped; a flag per ply counts once.'),
  }),
  rateLimits: [{ max: 10, windowSeconds: 3600 }],
  responses: {
    200: { description: 'The score, rank and field size.', schema: SubmitResponse },
    400: failure('A bad username or date, a day other than today or yesterday, or flags not a list.'),
    404: failure('No game for that day.'),
    409: failure('This name already submitted for that day.'),
    429: tooMany(),
    500: failure('Redis failed.'),
  },
});

export const leaderboard = endpoint({
  method: 'GET',
  path: '/api/blunderWatch/leaderboard',
  summary: 'A day’s top scores, and the asking player’s row when they’re below them.',
  query: z.object({
    date: isoDate('Invalid date format.').optional().describe('Defaults to today (UTC).'),
    limit: intParam('Invalid limit.')
      .transform((n) => Math.min(100, Math.max(1, n)))
      .optional()
      .describe('Rows to return, clamped to 1–100. Default 50.'),
    username: z.string().optional().describe('Adds `userRank` when that player is outside the top `limit`.'),
  }),
  cache: 'public, max-age=60',
  responses: {
    200: {
      description: 'The standings.',
      schema: z.object({
        leaderboard: z.array(LeaderboardEntry),
        userRank: LeaderboardEntry.nullable(),
        totalPlayers: z.number().int(),
        date: isoDate(),
      }),
    },
    400: failure('A bad date or limit.'),
    500: failure('Redis failed.'),
  },
});

export const blunderWatch = feature({
  id: 'blunder-watch',
  title: 'Blunder Watch',
  page: '/blunder-watch',
  doc: 'docs/blunder-watch.md',
  endpoints: [game, submit, leaderboard],
  data: [
    data({
      id: 'blunder-watch-game',
      title: 'Daily game',
      store: 'redis',
      location: 'blunderWatch:game:{YYYY-MM-DD}',
      format: 'JSON string',
      producer:
        'The Blunder Watch curation pipeline, outside this repository (tests seed one in scripts/journeys/blunder-watch.mjs).',
      consumers: 'The page loader, `GET /api/blunderWatch/game` and `POST /api/blunderWatch/submit`.',
      shared: true,
      notes: [
        'The page and the API key the day by UTC date. A stored game that doesn’t fit fails the request and is logged.',
      ],
      schema: StoredGame,
    }),
    data({
      id: 'blunder-watch-submission',
      title: 'Submission and summary',
      store: 'redis',
      location: 'blunderWatch:submission:{date}:{username}, blunderWatch:summary:{date}:{username}',
      format: 'JSON strings; the submission is set with NX, so a name submits once a day',
      producer: '`POST /api/blunderWatch/submit`',
      consumers: 'submit (the duplicate check) and `GET /api/blunderWatch/leaderboard` (the summary)',
      ttl: '7 days',
      schema: Submission,
    }),
    data({
      id: 'blunder-watch-leaderboard',
      title: 'Leaderboard',
      store: 'redis',
      location: 'blunderWatch:leaderboard:{date}',
      format: 'sorted set: username → score × 1e9 plus a time term, so an earlier equal score ranks higher',
      producer: '`POST /api/blunderWatch/submit`',
      consumers: '`GET /api/blunderWatch/leaderboard`, submit (rank)',
      ttl: '7 days',
    }),
  ],
});
