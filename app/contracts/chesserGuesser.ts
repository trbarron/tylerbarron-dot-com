import { z } from 'zod';
import { ApiError, data, endpoint, epochMs, failure, feature, intParam, isoDate, named } from './define';

/** The puzzle service (API Gateway + Lambda, outside this repository): a random position each call. */
export const PUZZLE_SOURCE_URL = 'https://f73vgbj1jk.execute-api.us-west-2.amazonaws.com/prod/chesserGuesser';

export const UpstreamResponse = named(
  'CgUpstreamResponse',
  z.object({
    body: z.string().describe('JSON for a `CgUpstreamPosition`: the Lambda proxy response, passed through.'),
  }),
  'What the puzzle service answers.',
);
export const UpstreamPosition = named(
  'CgUpstreamPosition',
  z.object({
    fen: z.string(),
    eval: z.union([z.string(), z.number()]).describe('Centipawns, White-positive; read with parseInt.'),
  }),
  'The position inside `body`.',
);

export const Puzzle = named(
  'CgPuzzle',
  z.object({ fen: z.string(), eval: z.number().int().describe('Centipawns, White-positive.') }),
);
export type Puzzle = z.infer<typeof Puzzle>;

export const DailyPuzzleSet = named(
  'CgDailyPuzzleSet',
  z.object({
    date: isoDate(),
    puzzles: z.array(Puzzle).length(4),
    seed: z.number().int().describe('The date as YYYYMMDD.'),
  }),
  'A day’s four puzzles, the same for everyone.',
);
export type DailyPuzzleSet = z.infer<typeof DailyPuzzleSet>;

export const LeaderboardEntry = named(
  'CgLeaderboardEntry',
  z.object({
    rank: z.number().int().min(1),
    username: z.string(),
    score: z.number().int().describe('Total centipawns off across the four puzzles: lower is better.'),
    completedPuzzles: z.number().int().min(0).max(4),
    timestamp: epochMs('when they last submitted; 0 if unknown.'),
  }),
);
export type LeaderboardEntry = z.infer<typeof LeaderboardEntry>;

/** A sliding-window limit's 429: the generic error plus when to come back. */
const slidingTooMany = {
  description: 'Over the rate limit.',
  schema: ApiError.extend({ retryAfter: z.number().int().describe('Seconds.'), resetAt: epochMs() }),
  headers: {
    'Retry-After': 'Seconds to wait.',
    'X-RateLimit-Remaining': 'Requests left in the window.',
    'X-RateLimit-Reset': 'Unix seconds when the window resets.',
  },
};

export const puzzles = endpoint({
  method: 'GET',
  path: '/api/chesserGuesser/puzzles',
  summary:
    'A day’s four puzzles. The first request for a day fetches them from the puzzle service and keeps them a week.',
  query: z.object({ date: isoDate().optional().describe('Defaults to today (the server’s date: UTC in production).') }),
  rateLimits: [{ max: 20, windowSeconds: 60, per: 'IP address (sliding window)' }],
  cache: 'public, max-age=3600',
  notes: ['A puzzle the service fails to give after three tries is the start position, with eval 0.'],
  responses: {
    200: { description: 'The puzzles.', schema: DailyPuzzleSet },
    400: failure('A bad date.'),
    429: slidingTooMany,
    500: failure('Redis failed.'),
  },
});

const USERNAME_MESSAGE = 'Invalid username. Use 1-20 alphanumeric characters or underscores.';

export const submit = endpoint({
  method: 'POST',
  path: '/api/chesserGuesser/submit',
  summary: 'Submit a guess for one of the day’s puzzles, once per puzzle per name.',
  body: z.object({
    username: z.string({ error: USERNAME_MESSAGE }).regex(/^[a-zA-Z0-9_]{1,20}$/, { error: USERNAME_MESSAGE }),
    date: isoDate().optional().describe('Defaults to today; only today or yesterday.'),
    puzzleIndex: z
      .number({ error: 'Invalid puzzle index. Must be 0-3.' })
      .int({ error: 'Invalid puzzle index. Must be 0-3.' })
      .min(0, { error: 'Invalid puzzle index. Must be 0-3.' })
      .max(3, { error: 'Invalid puzzle index. Must be 0-3.' }),
    guess: z.number({ error: 'Invalid guess. Must be a number.' }).describe('Centipawns, White-positive.'),
    actualEval: z.unknown().optional().describe('Ignored: the server looks the eval up.'),
  }),
  rateLimits: [
    { max: 40, windowSeconds: 3600 },
    { max: 1, windowSeconds: 2, per: 'username (sliding window)' },
  ],
  notes: ['A name joins the leaderboard once it has submitted all four puzzles.'],
  responses: {
    200: {
      description: 'This puzzle’s score and the day so far.',
      schema: z.object({
        score: z.number().describe('Centipawns off on this puzzle.'),
        totalScore: z.number(),
        puzzlesCompleted: z.number().int().min(1).max(4),
      }),
    },
    400: failure('A bad field, or a day other than today or yesterday.'),
    404: failure('The day’s puzzles were never fetched, or no puzzle at that index.'),
    409: failure('Already submitted this puzzle.'),
    429: {
      description: 'Over a limit: the hourly one answers `ApiError`, the cooldown adds `retryAfter` and `resetAt`.',
      schema: slidingTooMany.schema.partial({ retryAfter: true, resetAt: true }),
      headers: slidingTooMany.headers,
    },
    500: failure('Redis failed.'),
  },
});

export const leaderboard = endpoint({
  method: 'GET',
  path: '/api/chesserGuesser/leaderboard',
  summary: 'A day’s best totals, and the asking player’s row when they’re below them.',
  query: z.object({
    date: isoDate().optional().describe('Defaults to today (the server’s date: UTC in production).'),
    limit: intParam('Invalid limit. Must be 1-100.')
      .pipe(
        z
          .number()
          .min(1, { error: 'Invalid limit. Must be 1-100.' })
          .max(100, { error: 'Invalid limit. Must be 1-100.' }),
      )
      .optional()
      .describe('Rows to return, 1–100. Default 50.'),
    username: z.string().optional().describe('Adds `userRank` when that player is outside the top `limit`.'),
    t: z.string().optional().describe('Ignored: the page adds the time to skip caches.'),
  }),
  rateLimits: [{ max: 30, windowSeconds: 60, per: 'IP address (sliding window)' }],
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
    429: slidingTooMany,
    500: failure('Redis failed.'),
  },
});

export const chesserGuesser = feature({
  id: 'chesser-guesser',
  title: 'Chesser Guesser',
  page: '/chesser-guesser',
  doc: 'docs/chesser-guesser.md',
  endpoints: [puzzles, submit, leaderboard],
  data: [
    data({
      id: 'chesser-guesser-puzzle-service',
      title: 'Puzzle service',
      store: 'third-party',
      location: `GET ${PUZZLE_SOURCE_URL}`,
      format: 'JSON, with the position as a JSON string in `body`',
      producer: 'The chesserGuesser Lambda behind API Gateway (Python and DynamoDB, outside this repository).',
      consumers: 'The page loader (endless mode) and `GET /api/chesserGuesser/puzzles`.',
      shared: true,
      notes: [
        'An answer that doesn’t fit is treated as a failed call: the page shows the start position, the daily set retries.',
      ],
      schema: UpstreamResponse,
    }),
    data({
      id: 'chesser-guesser-daily-puzzles',
      title: 'Daily puzzles',
      store: 'redis',
      location: 'chesserGuesser:dailyPuzzles:{date}',
      format: 'JSON string',
      producer: 'The first `GET /api/chesserGuesser/puzzles` for a day.',
      consumers: 'puzzles, and submit (the authoritative evals).',
      ttl: '7 days',
      schema: DailyPuzzleSet,
    }),
    data({
      id: 'chesser-guesser-submissions',
      title: 'Submissions',
      store: 'redis',
      location:
        'chesserGuesser:submission:{date}:{username}:{puzzleIndex}, chesserGuesser:completed:{date}:{username}, chesserGuesser:summary:{date}:{username}',
      format: 'JSON string set with NX (one per puzzle); an integer count; a JSON summary',
      producer: '`POST /api/chesserGuesser/submit`',
      consumers: 'submit and the leaderboard.',
      ttl: '7 days',
      schema: z.object({
        username: z.string(),
        date: isoDate(),
        puzzleIndex: z.number().int().min(0).max(3),
        guess: z.number(),
        actualEval: z.number(),
        score: z.number(),
        timestamp: epochMs(),
      }),
    }),
    data({
      id: 'chesser-guesser-leaderboard',
      title: 'Leaderboard',
      store: 'redis',
      location: 'chesserGuesser:leaderboard:{date}',
      format: 'sorted set: username → total centipawns off, ascending (lowest is best)',
      producer: 'submit, once a name has all four puzzles in.',
      consumers: '`GET /api/chesserGuesser/leaderboard`',
      ttl: '7 days',
    }),
    data({
      id: 'chesser-guesser-rate-limits',
      title: 'Sliding-window limits',
      store: 'redis',
      location: 'ratelimit:puzzles:{ip}, ratelimit:leaderboard:{ip}, ratelimit:cooldown:{username}',
      format: 'sorted set of request times (ms), trimmed to the window on each check',
      producer: 'utils/chesserGuesser/rateLimit.server.ts',
      consumers: 'The same.',
      ttl: 'Twice the window',
    }),
  ],
});
