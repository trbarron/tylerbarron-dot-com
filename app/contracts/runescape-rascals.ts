import { z } from 'zod';
import { data, endpoint, epochMs, failure, feature, named } from './define';

export const Skill = named(
  'RrSkill',
  z.object({
    name: z.string(),
    level: z.number().int(),
  }),
);
export type Skill = z.infer<typeof Skill>;

export const BotMetrics = named(
  'RrBotMetrics',
  z.looseObject({
    decisionsPerHour: z.number().nullable().describe('Null for the first ten minutes of a run, when rates are noise.'),
    xpPerHour: z.number().nullable(),
    repeatRate: z.number(),
    rest: z.number(),
    leaningAlignment: z.number().nullable(),
    commitments: z.object({
      made: z.number().int(),
      done: z.number().int(),
      dropped: z.number().int(),
      open: z.number().int(),
      carriedDone: z.number().int().optional(),
      carriedDropped: z.number().int().optional(),
    }),
    costUsd: z.number(),
    cacheHitRate: z.number(),
  }),
);
export type BotMetrics = z.infer<typeof BotMetrics>;

export const Routine = named(
  'RrRoutine',
  z.object({
    name: z.string(),
    repeat: z.boolean(),
    step: z.number().int().describe('Index of the step running now.'),
    steps: z.array(z.string()),
  }),
  'A named sequence of steps a bot is running in order.',
);
export type Routine = z.infer<typeof Routine>;

const Pos = z.object({ x: z.number(), z: z.number() });
const Hp = z.object({ cur: z.number().int(), max: z.number().int() });

export const Bot = named(
  'RrBot',
  z.looseObject({
    name: z.string(),
    totalLevel: z.number().int(),
    combat: z.number().int().nullable(),
    hp: Hp.nullable(),
    action: z.string().describe('What they are doing now, e.g. "bronze bars: step 3/5, smelt (bronze) (2 min)".'),
    actionSince: epochMs(),
    location: z.string(),
    pos: Pos.nullable(),
    trail: z.array(Pos).describe('Recent positions, oldest first.'),
    skills: z.array(Skill),
    missing: z.array(z.string()),
    goal: z.string(),
    routine: Routine.nullish().describe('The routine running now, if any.'),
    bank: z
      .object({ t: epochMs(), items: z.record(z.string(), z.number()) })
      .nullish()
      .describe('Their bank as last seen open.'),
    deaths: z.number().int(),
    shotAt: epochMs('0 if no screenshot yet.'),
    portraitVersion: z
      .string()
      .optional()
      .describe('Version of the last published appearance; absent on older snapshots.'),
    portraitAngles: z
      .number()
      .int()
      .optional()
      .describe('Views around the figure the live portrait was rendered with; absent means front view only.'),
    portraitAt: epochMs().optional(),
    metrics: BotMetrics.optional(),
  }),
);
export type Bot = z.infer<typeof Bot>;

export const FastBot = named(
  'RrFastBot',
  z.looseObject({
    name: z.string(),
    action: z.string(),
    actionSince: epochMs(),
    location: z.string(),
    pos: Pos.nullable(),
    hp: Hp.nullable(),
  }),
  'A character’s fast-changing fields, laid over the core bot.',
);
export type FastBot = z.infer<typeof FastBot>;

export const FastLane = named(
  'RrFastLane',
  z.looseObject({
    generatedAt: epochMs(),
    lastEventAt: epochMs().optional(),
    uptimeMin: z.number(),
    bots: z.array(FastBot),
  }),
  'The fast-lane payload published every 15 seconds.',
);
export type FastLane = z.infer<typeof FastLane>;

export const RouteOutcome = z.enum(['safe', 'hurt', 'died', 'failed']);
export type RouteOutcome = z.infer<typeof RouteOutcome>;

export const Route = named(
  'RrRoute',
  z.object({
    from: z.string(),
    to: z.string(),
    trips: z.number().int(),
    safe: z.number().int(),
    hurt: z.number().int(),
    died: z.number().int(),
    failed: z.number().int(),
    last: z.object({
      bot: z.string(),
      t: epochMs(),
      outcome: RouteOutcome,
      note: z.string().optional(),
    }),
  }),
  'One road in the party’s travel log, between two landmarks.',
);
export type Route = z.infer<typeof Route>;

export const ScorecardRow = named(
  'RrScorecardRow',
  z.looseObject({
    t: z.string(),
    name: z.string(),
    note: z.string(),
    from: epochMs(),
    to: epochMs(),
    activeHours: z.number(),
    decisionsPerHour: z.number().nullable(),
    stepsPerHour: z.number().nullable(),
    medianStepSeconds: z.number().nullable(),
    blocked: z.number().nullable(),
    interrupted: z.number().nullable(),
    postsPerHour: z.number().nullable(),
    xpPerHour: z.number().nullable(),
    xpShare: z.object({
      making: z.number(),
      gathering: z.number(),
      combat: z.number(),
      thieving: z.number(),
    }),
    deaths: z.number().int(),
    milestones: z.number().int(),
    costPerHour: z.number().nullable(),
  }),
  'One change to the agents and how the party did until the next one (active time only).',
);
export type ScorecardRow = z.infer<typeof ScorecardRow>;

export const Milestone = named(
  'RrMilestone',
  z.object({
    id: z.number().int(),
    what: z.string(),
    needs: z.string(),
    done: z.boolean(),
  }),
);
export type Milestone = z.infer<typeof Milestone>;

export const Mission = named(
  'RrMission',
  z.object({
    mission: z.string(),
    title: z.string(),
    why: z.string(),
    milestones: z.array(Milestone),
    proposedBy: z.string(),
    council: z.number().int(),
    set: epochMs(),
    unanimous: z.boolean(),
  }),
);
export type Mission = z.infer<typeof Mission>;

export const Post = named(
  'RrPost',
  z.object({
    id: z.number().int(),
    t: epochMs(),
    from: z.string(),
    to: z.string(),
    text: z.string(),
    council: z.number().int().optional(),
  }),
);
export type Post = z.infer<typeof Post>;

export const LogEntry = named(
  'RrLogEntry',
  z.object({
    t: epochMs(),
    bot: z.string(),
    kind: z.string(),
    title: z.string(),
    detail: z.string().optional(),
  }),
);
export type LogEntry = z.infer<typeof LogEntry>;

export const Achievement = named(
  'RrAchievement',
  z.object({
    id: z.string(),
    name: z.string(),
    by: z.string().describe('The character who unlocked it.'),
    t: epochMs(),
  }),
);
export type Achievement = z.infer<typeof Achievement>;

export const Snapshot = named(
  'RrSnapshot',
  z.looseObject({
    generatedAt: epochMs(),
    assetBase: z
      .string()
      .optional()
      .describe('Where live portraits and screenshots are served from (the bucket); absent means the API routes.'),
    lastEventAt: epochMs('when any character last did or decided anything. Newer snapshots only.').optional(),
    uptimeMin: z.number(),
    partyTotal: z.number().int(),
    bots: z.array(Bot),
    plan: z
      .object({
        council: z.number().int(),
        made: epochMs(),
        agreed: z.boolean(),
        entries: z.record(
          z.string(),
          z.object({
            commitment: z.string(),
            asks: z.array(z.object({ to: z.string(), what: z.string() })),
          }),
        ),
      })
      .nullable(),
    teamGoal: Mission.nullable(),
    board: z.array(Post),
    log: z.array(LogEntry),
    history: z.array(z.object({ t: epochMs(), levels: z.record(z.string(), z.number().int()) })),
    achievements: z.array(Achievement).optional().describe('Every firsts-and-marks unlock, oldest first.'),
    landmarks: z.array(z.object({ name: z.string(), short: z.string().optional(), x: z.number(), z: z.number() })),
    routes: z.array(Route).optional(),
    scorecard: z.array(ScorecardRow).optional(),
    party: z.object({
      costPerHour: z.number(),
      cacheHitRate: z.number(),
      councils: z.number().int(),
      councilsAgreed: z.number().int(),
    }),
    spend: z.object({
      usd: z.number(),
      budgetUsd: z.number(),
      calls: z.number().int(),
      model: z.string(),
    }),
  }),
  'The party’s assembled state, owned by the orchestrator in runscape-local/agents.',
);
export type Snapshot = z.infer<typeof Snapshot>;

export const getSnapshot = endpoint({
  method: 'GET',
  path: '/api/runescape-rascals/snapshot',
  summary: 'The party’s latest snapshot, or the archived one when no live run is publishing.',
  cache: 'public, max-age=10, s-maxage=10',
  responses: {
    200: {
      description: 'The snapshot, or null when nothing has been published or archived.',
      schema: z.object({ snapshot: Snapshot.nullable() }),
    },
    500: failure('Redis failed.'),
  },
});

export const runescapeRascals = feature({
  id: 'runescape-rascals',
  title: 'Runescape Rascals',
  page: '/runescape-rascals',
  endpoints: [getSnapshot],
  data: [
    data({
      id: 'runescape-rascals-fast',
      title: 'Live fast lane',
      store: 'redis',
      location: 'runescapeRascals:snapshot:fast',
      format: 'JSON string',
      producer: 'The party’s orchestrator (`runscape-local/agents/lanes.ts`), every 15 seconds.',
      consumers: '`GET /api/runescape-rascals/snapshot` and the `/runescape-rascals` page loader.',
      ttl: '7 days (set by the publisher).',
      shared: true,
      schema: FastLane,
    }),
    data({
      id: 'runescape-rascals-sections',
      title: 'Live sections',
      store: 'redis',
      location: 'runescapeRascals:snapshot:{core|log|history|routes|achievements|scorecard}',
      format: 'gzipped JSON',
      producer: 'The party’s orchestrator (`runscape-local/agents/lanes.ts`), on slower cadences.',
      consumers:
        '`GET /api/runescape-rascals/snapshot` and `/runescape-rascals`, cached in-process (30 s for `core`/`log`, 150 s for the rest) and merged with the fast lane.',
      ttl: '7 days (set by the publisher).',
      shared: true,
      notes: [
        '`core` holds the base `Snapshot` fields (without the fast lane or slower sections). Each other key wraps its own top-level property (`{ log }`, `{ history }`, `{ routes }`, `{ achievements }`, `{ scorecard }`).',
      ],
    }),
    data({
      id: 'runescape-rascals-snapshot',
      title: 'Full snapshot (legacy & archive)',
      store: 'redis',
      location:
        'runescapeRascals:snapshot (plain JSON, 7-day TTL) and runescapeRascals:archive (gzipped JSON, no expiry)',
      format: 'JSON string (legacy) / gzipped JSON (archive)',
      producer:
        'Older orchestrator builds (`runescapeRascals:snapshot`) and `scripts/archive-runescape-rascals.mjs` (`runescapeRascals:archive`).',
      consumers:
        '`GET /api/runescape-rascals/snapshot` and `/runescape-rascals` as fallbacks when no live split publication is present.',
      shared: true,
      notes: ['If an archived snapshot omits `assetBase`, the reader defaults it to `/images/rascals-live`.'],
      schema: Snapshot,
    }),
  ],
});
