import { z } from 'zod';
import { ApiError, data, endpoint, epochMs, failure, feature, intParam, isoDate, named, tooMany } from './define';
import { Username } from './username';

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

export const Submission = named(
  'CgSubmission',
  z.object({
    username: z.string(),
    date: isoDate(),
    puzzleIndex: z.number().int().min(0).max(3),
    guess: z.number(),
    actualEval: z.number(),
    score: z.number(),
    timestamp: epochMs(),
  }),
  'One guess, as stored.',
);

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

export const puzzles = endpoint({
  method: 'GET',
  path: '/api/chesser-guesser/puzzles',
  summary:
    'A day’s four puzzles. The first request for a day fetches them from the puzzle service and keeps them a week.',
  query: z.object({ date: isoDate().optional().describe('Defaults to today (the server’s date: UTC in production).') }),
  rateLimits: [{ max: 20, windowSeconds: 60 }],
  cache: 'public, max-age=3600',
  notes: ['If the service fails three times for a puzzle, the request fails and nothing is kept.'],
  responses: {
    200: { description: 'The puzzles.', schema: DailyPuzzleSet },
    400: failure('A bad date.'),
    429: tooMany(),
    500: failure('Redis or the puzzle service failed.'),
  },
});

export const submit = endpoint({
  method: 'POST',
  path: '/api/chesser-guesser/submit',
  summary: 'Submit a guess for one of the day’s puzzles, once per puzzle per name.',
  body: z.object({
    username: Username,
    date: isoDate().optional().describe('Defaults to today; only today or yesterday.'),
    puzzleIndex: z
      .number({ error: 'Invalid puzzle index. Must be 0-3.' })
      .int({ error: 'Invalid puzzle index. Must be 0-3.' })
      .min(0, { error: 'Invalid puzzle index. Must be 0-3.' })
      .max(3, { error: 'Invalid puzzle index. Must be 0-3.' }),
    guess: z.number({ error: 'Invalid guess. Must be a number.' }).describe('Centipawns, White-positive.'),
    actualEval: z.unknown().optional().describe('Ignored: the server looks the eval up.'),
  }),
  rateLimits: [{ max: 40, windowSeconds: 3600 }],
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
    409: {
      description: 'Already submitted this puzzle. `saved` is the guess that counts, so a retry can carry on.',
      schema: ApiError.extend({ saved: z.object({ guess: z.number(), totalScore: z.number() }).optional() }),
    },
    429: tooMany(),
    500: failure('Redis failed.'),
  },
});

export const leaderboard = endpoint({
  method: 'GET',
  path: '/api/chesser-guesser/leaderboard',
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
  rateLimits: [{ max: 30, windowSeconds: 60 }],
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
    429: tooMany(),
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
      consumers: 'The page loader (endless mode) and `GET /api/chesser-guesser/puzzles`.',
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
      producer: 'The first `GET /api/chesser-guesser/puzzles` for a day.',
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
      producer: '`POST /api/chesser-guesser/submit`',
      consumers: 'submit and the leaderboard.',
      ttl: '7 days',
      schema: Submission,
    }),
    data({
      id: 'chesser-guesser-leaderboard',
      title: 'Leaderboard',
      store: 'redis',
      location: 'chesserGuesser:leaderboard:{date}',
      format: 'sorted set: username → total centipawns off, ascending (lowest is best)',
      producer: 'submit, once a name has all four puzzles in.',
      consumers: '`GET /api/chesser-guesser/leaderboard`',
      ttl: '7 days',
    }),
  ],
});
