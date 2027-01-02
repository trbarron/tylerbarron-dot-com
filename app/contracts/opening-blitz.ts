import { z } from 'zod';
import { PAGE } from '~/features/opening-blitz/lib/practice-log';
import { maxScore } from '~/features/opening-blitz/lib/scoring';
import { ApiError, data, endpoint, failure, feature, named, tooMany } from './define';
import { Username as SharedUsername } from './username';
import { USERNAME_RULE } from '~/utils/username';

/** More answers than any run can give at 5 s a move inside an hour-long session. */
export const MAX_ATTEMPTS = 5000;

export const Username = SharedUsername.describe('Case-insensitive: the first spelling used is kept.');

/** A browser's secret for its username; the body carries it because CloudFront drops Authorization headers. */
export const Token = z.string().regex(/^[A-Za-z0-9_-]{32}$/);
const ClaimId = z.string().regex(/^[A-Za-z0-9_-]{16}$/);

const count = z.number({ error: 'Invalid run.' }).int({ error: 'Invalid run.' }).nonnegative({ error: 'Invalid run.' });

const RunFields = z.object({
  score: count,
  correct: count,
  attempts: count.min(1).max(MAX_ATTEMPTS),
  runId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{12,64}$/)
    .optional()
    .describe('Makes a retry count once. Older tabs post without one.'),
});
const possible = (r: z.infer<typeof RunFields>) => r.correct <= r.attempts && r.score <= maxScore(r.correct);

/** A finished timed run, scored in the browser: the server can only check the numbers are possible. */
export const RunPost = RunFields.refine(possible, { error: 'Invalid run.' });
export type RunPost = z.infer<typeof RunPost>;

const Standing = named(
  'ObStanding',
  z.object({ rank: z.number().int().min(1), username: z.string(), total: z.number() }),
);
export const Standings = named(
  'ObStandings',
  z.object({
    total: z.number().describe('Every run’s points, named players or not.'),
    runs: z.number().int(),
    players: z.number().int(),
    top: z.array(Standing).max(20),
    you: Standing.nullable().describe('The asking player’s row, if they have points.'),
  }),
  'The shared leaderboard.',
);
export type Standing = z.infer<typeof Standing>;
export type Standings = z.infer<typeof Standings>;

export const player = endpoint({
  method: 'POST',
  path: '/api/opening-blitz/player',
  summary:
    'Use a username in this browser, claiming it if it’s new. Each browser gets its own token, so a name works on several devices.',
  body: z.object(
    {
      username: Username,
      unclaimed: ClaimId.optional()
        .catch(undefined)
        .describe('The `unclaimed` id from a run posted just before: its points move to this name.'),
    },
    { error: USERNAME_RULE },
  ),
  rateLimits: [{ max: 10, windowSeconds: 3600 }],
  responses: {
    200: {
      description: 'The name (first spelling) and this browser’s token for it.',
      schema: z.object({ username: z.string(), token: Token }),
    },
    400: failure('Not JSON, or a bad username.'),
    429: tooMany(),
    500: failure('Redis failed.'),
  },
});

export const run = endpoint({
  method: 'POST',
  path: '/api/opening-blitz/run',
  summary: 'Add a finished run to the all-players total and, with a token, to that player’s own.',
  body: RunFields.extend({
    token: z.string().optional().describe('A player token. A malformed or unknown one answers 401.'),
  })
    .refine(possible, { error: 'Invalid run.' })
    .describe(
      'A finished timed run, scored in the browser. The server checks the numbers are possible: correct ≤ attempts, score ≤ the most `correct` answers can earn.',
    ),
  rateLimits: [{ max: 120, windowSeconds: 3600 }],
  responses: {
    200: {
      description: 'Counted.',
      schema: z.object({
        unclaimed: z
          .string()
          .optional()
          .describe('Sent for a scoring run with no token: post it with a new username within an hour to credit it.'),
      }),
    },
    400: failure('Not JSON, or impossible numbers.'),
    401: failure('Unknown player token.'),
    429: tooMany(),
    500: failure('Redis failed.'),
  },
});

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const time = z.number().int().nonnegative();
const strings = z.array(z.string());

/**
 * One event in a player's practice log. The server checks these fields and stores the event as
 * sent, so other fields survive (the full types are in features/opening-blitz/lib/).
 */
export const PracticeEvent = named(
  'ObPracticeEvent',
  z.discriminatedUnion('kind', [
    z.looseObject({
      kind: z.literal('answer'),
      data: z
        .looseObject({
          runId: id,
          eventId: id.describe('`<runId>-…`'),
          repertoireId: id,
          at: time,
          kind: z
            .enum(['book', 'offBook', 'recognition'])
            .describe('`offBook` and `recognition` are only in logs from before those modes were removed.'),
          outcome: z.enum(['right', 'wrong', 'time', 'unchecked']),
          key: z.string(),
          played: z.string(),
          moves: strings,
          book: strings,
          ms: z.number().nullable(),
        })
        .refine((a) => a.eventId.startsWith(a.runId + '-'), { error: 'eventId must start with runId-' }),
    }),
    z.looseObject({
      kind: z.literal('run'),
      data: z.looseObject({
        id,
        repertoireId: id,
        startedAt: time,
        endedAt: time.nullable().describe('Null while the run is going.'),
        timed: z.boolean(),
        config: z.looseObject({}),
      }),
    }),
    z
      .looseObject({
        kind: z.literal('game'),
        data: z.looseObject({
          game: z.looseObject({
            id,
            startedAt: time,
            endedAt: time,
            moves: z.array(z.unknown()),
            scenario: z.unknown().refine((s) => !!s, { error: 'scenario is required' }),
          }),
        }),
      })
      .describe('Only in logs from before Beyond the Book was removed.'),
  ]),
  'An event in a practice log, stored as sent: other fields survive. Full types in features/opening-blitz/lib/.',
);

export const PracticeRow = named(
  'ObPracticeRow',
  z.object({ version: z.literal(1), device: z.string(), event: PracticeEvent }),
  'A stored practice-log row.',
);

export const PracticeBatch = z.array(PracticeEvent).min(1).max(PAGE);
export const DeviceId = id.describe('This browser’s id.');

const practiceFailure = (description: string) => ({ description, schema: ApiError });

export const practice = endpoint({
  method: 'POST',
  path: '/api/opening-blitz/practice',
  summary: 'Append to, or read a page of, the player’s practice log, shared by their devices.',
  auth: '`token`: the player’s token from `/api/opening-blitz/player`.',
  body: z.discriminatedUnion('action', [
    z.object({
      action: z.literal('read'),
      token: Token,
      after: z
        .string()
        .regex(/^[a-zA-Z0-9_-]{1,120}$/)
        .optional()
        .describe('The `next` of the previous page.'),
    }),
    z.object({
      action: z.literal('append'),
      token: Token,
      device: DeviceId,
      events: PracticeBatch,
    }),
  ]),
  rateLimits: [{ max: 1800, windowSeconds: 3600 }],
  cache: 'no-store',
  notes: [
    'Every failure says only `Practice log unavailable.`; the status tells them apart.',
    'Bodies over 256 KB answer 413; the browser splits the batch and retries.',
  ],
  responses: {
    200: {
      description: 'For `read`, a page of rows; for `append`, a receipt.',
      schema: z.union([
        z.object({ rows: z.array(PracticeRow), next: z.string().optional().describe('Absent on the last page.') }),
        z.object({ saved: z.literal(true) }),
      ]),
    },
    400: practiceFailure('Not JSON, or a bad action, page or event.'),
    401: practiceFailure('A malformed or unknown token.'),
    413: practiceFailure('Body over 256 KB.'),
    429: practiceFailure('Over the rate limit.'),
    503: practiceFailure('Storage failed.'),
  },
});

export const leaderboard = endpoint({
  method: 'GET',
  path: '/api/opening-blitz/leaderboard',
  summary: 'The all-players total, the top 20 players, and the asking player’s row.',
  query: z.object({
    username: Username.optional().catch(undefined).describe('Adds `you`. A malformed name is ignored.'),
  }),
  cache: 'no-store',
  responses: {
    200: { description: 'The standings.', schema: Standings },
    500: failure('Redis failed.'),
  },
});

export const openingBlitz = feature({
  id: 'opening-blitz',
  title: 'Opening Blitz',
  page: '/opening-blitz',
  doc: 'docs/opening-blitz.md',
  endpoints: [player, run, practice, leaderboard],
  data: [
    data({
      id: 'opening-blitz-totals',
      title: 'Totals',
      store: 'redis',
      location: 'openingBlitz:total, openingBlitz:runs, openingBlitz:totals',
      format: 'two integer strings (all points, all runs) and a sorted set: username → points',
      producer:
        '`POST /api/opening-blitz/run` (one Lua script, with the receipt) and `/player` (credits an unclaimed run).',
      consumers: '`GET /api/opening-blitz/leaderboard`',
    }),
    data({
      id: 'opening-blitz-names',
      title: 'Usernames and tokens',
      store: 'redis',
      location: 'openingBlitz:name:{lower-case username}, openingBlitz:token:{sha256 of token}',
      format: 'strings: the first spelling of the name; the name a token belongs to',
      producer: '`POST /api/opening-blitz/player`',
      consumers: 'The run and practice routes, to turn a token into a name.',
      notes: ['Only a hash of each token is stored.'],
    }),
    data({
      id: 'opening-blitz-receipts',
      title: 'Run receipts and unclaimed runs',
      store: 'redis',
      location: 'openingBlitz:receipt:{username}:{runId}, openingBlitz:unclaimed:{claim id}',
      format: 'strings: the claim id a run was answered with; the points of a run posted without a name',
      producer: '`POST /api/opening-blitz/run`',
      consumers: '`POST /api/opening-blitz/run` (a retry gets the first answer) and `/player` (credits the points).',
      ttl: '1 hour',
    }),
    data({
      id: 'opening-blitz-practice-log',
      title: 'Practice log',
      store: 'dynamodb',
      location: 'table $PRACTICE_LOG_TABLE (infra/practice-log.mjs); in development, Redis hash practice:{player}',
      format: 'item per event: player (partition key, lower-case name), eventId (sort key), payload (the row as JSON)',
      producer: '`POST /api/opening-blitz/practice` with `append`; a put never overwrites an existing eventId.',
      consumers: '`POST /api/opening-blitz/practice` with `read`.',
      notes: ['eventId is `answer-<eventId>`, `game-<id>`, or `start-`/`end-<run id>`.'],
      schema: PracticeRow,
    }),
  ],
});
