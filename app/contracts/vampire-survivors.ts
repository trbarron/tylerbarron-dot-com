import { z } from 'zod';
import { data, endpoint, failure, feature, named, tooMany } from './define';

/** Most kills a recorded run can claim; also the tie-break's base in the stored rank. */
export const MAX_KILLS = 100_000;

const whole = (low: number, high: number) => z.number().int().min(low).max(high);

export const RecorderScore = named(
  'VsRecorderScore',
  z.object({
    name: z
      .string()
      .transform((n) => n.normalize('NFKC').trim())
      .pipe(
        z
          .string()
          .min(1)
          .refine((n) => [...n].length <= 32 && !/\p{C}/u.test(n)),
      )
      .describe('1–32 characters after NFKC and trimming; no control or format characters. Case-insensitive.'),
    seed: whole(1, 2147483646)
      .nullish()
      .transform((s) => s ?? null)
      .describe('Null when the run’s seed is unknown.'),
    time: whole(1, 3600).describe('Seconds survived.'),
    level: whole(1, 500),
    kills: whole(0, MAX_KILLS),
  }),
  'A run the local recorder reports.',
);
export type RecorderScore = z.output<typeof RecorderScore>;

const Score = named(
  'VsScore',
  z.object({
    name: z.string(),
    kind: z.enum(['human', 'bot', 'rl']),
    mode: z.string().describe('How the score was made, e.g. "Mean of 192 seeds" or "Self-reported".'),
    seed: z.number().int().nullable(),
    time: z.number().describe('Seconds survived; a mean for agents scored over many seeds.'),
    level: z.number(),
    kills: z.number(),
    reached21: z.number().int().nullable().describe('Runs (of the seeds) that reached 21:00.'),
    reached26: z.number().int().nullable(),
    seedGame: z
      .object({ seed: z.number().int(), time: z.number(), level: z.number(), kills: z.number() })
      .nullable()
      .describe('The agent’s game on the Bot Lab seed.'),
  }),
  'A leaderboard row: a curated bot or RL agent, or a human’s best.',
);

export type LeaderboardScore = z.infer<typeof Score>;

/** app/features/vampire-survivors/lib/snapshot.json: the curated bots and agents. */
export const Snapshot = z.object({ updatedOn: z.string(), youtubeId: z.string(), scores: z.array(Score) });

export const Leaderboard = z.object({
  scores: z.array(Score).describe('Longest survival first, then most kills.'),
  leaderboardAvailable: z.boolean().describe('False when Redis failed: only the curated scores are shown.'),
});

export const scores = endpoint({
  method: 'GET',
  path: '/api/vampire-survivors/scores',
  summary: 'The leaderboard: curated bots and agents, and each human’s best recorded run.',
  cache: 'no-store',
  responses: { 200: { description: 'The leaderboard.', schema: Leaderboard } },
});

export const submitScore = endpoint({
  method: 'POST',
  path: '/api/vampire-survivors/scores',
  summary: 'Record a run from the local recorder. Only a name’s best (time, then kills) is kept.',
  body: RecorderScore,
  rateLimits: [{ max: 30, windowSeconds: 3600 }],
  cache: 'no-store',
  notes: ['`Content-Type` must be `application/json`; bodies over 1024 characters answer 413.'],
  responses: {
    200: {
      description: 'Saved, or kept the better run.',
      schema: z.object({ improved: z.boolean().describe('False when the name already had a run at least as good.') }),
    },
    400: failure('Not a valid score.'),
    413: failure('The body is too large.'),
    415: failure('Not JSON.'),
    429: tooMany(),
    503: failure('Redis failed.'),
  },
});

export const vampireSurvivors = feature({
  id: 'vampire-survivors',
  title: 'Vampire Survivors Bot Lab',
  page: '/vampire-survivors',
  endpoints: [scores, submitScore],
  data: [
    data({
      id: 'vampire-survivors-leaderboard',
      title: 'Human leaderboard',
      store: 'redis',
      location: '{vampire-survivors}:leaderboard:v1:ranks, {vampire-survivors}:leaderboard:v1:results',
      format:
        'sorted set: player key (NFKC, trimmed, lower case) → time × 100001 + kills; hash: player key → the run as JSON',
      producer: '`POST /api/vampire-survivors/scores` (one Lua script keeps only a better run).',
      consumers: 'The page loader and `GET /api/vampire-survivors/scores` (the top 100).',
      schema: RecorderScore,
    }),
    data({
      id: 'vampire-survivors-snapshot',
      title: 'Curated scores',
      store: 'repo',
      location: 'app/features/vampire-survivors/lib/snapshot.json',
      format: 'JSON, bundled: `{ updatedOn, youtubeId, scores: VsScore[] }`',
      producer: 'Edited by hand when a bot or agent is verified.',
      consumers: 'The leaderboard.',
      schema: Snapshot,
    }),
  ],
});
