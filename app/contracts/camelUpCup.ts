import { z } from 'zod';
import { data, endpoint, failure, feature, named } from './define';

export const MAX_BOT_FILE_BYTES = 64 * 1024;
export const BOT_NAME_RE = /^[A-Za-z][A-Za-z0-9_-]{2,23}$/;

const BOT_NAME_MESSAGE =
  'Bot name must be 3–24 characters: letters, digits, underscores, or dashes, starting with a letter.';
export const BotName = z.string({ error: BOT_NAME_MESSAGE }).regex(BOT_NAME_RE, { error: BOT_NAME_MESSAGE });

const AUTHOR_MESSAGE = 'Author name is required (max 40 characters).';
export const Author = z
  .string({ error: AUTHOR_MESSAGE })
  .max(40, { error: AUTHOR_MESSAGE })
  .refine((a) => a.trim().length > 0, { error: AUTHOR_MESSAGE })
  .describe('Stored trimmed.');

const Bot = named(
  'CuLeaderboardBot',
  z.object({
    name: z.string(),
    author: z.string().nullable(),
    model: z.string().nullish().describe('The LLM that wrote the bot, if any (house bots only).'),
    note: z.string().nullish().describe('Free-text provenance, e.g. "Hand-coded; won the original Cup".'),
    year: z.number().int().nullish(),
    builtin: z.boolean().describe('A house bot.'),
    submitted: z.string().nullish().describe('ISO-8601 UTC submission time; absent for house bots and older boards.'),
    elo: z.number().nullish(),
    eloLow: z.number().nullish().describe('Bottom of the 95% range for `elo`. Absent on older boards.'),
    eloHigh: z.number().nullish().describe('Top of the 95% range for `elo`. Absent on older boards.'),
    wins: z.number().describe('Can be fractional when games end in a tie.'),
    games: z.number().int(),
    winPct: z.number(),
    avgCoins: z.number(),
    avgMoveMs: z.number(),
    maxMoveMs: z.number(),
    actions: z.record(z.string(), z.number()).describe('How often the bot took each kind of action.'),
  }),
);
export type LeaderboardBot = z.infer<typeof Bot>;

const HeadToHead = named(
  'CuHeadToHead',
  z.object({
    bot: z.string(),
    opponent: z.string(),
    games: z.number().int().positive().describe('Recorded games with both bots at the table.'),
    aheadPct: z
      .number()
      .min(0)
      .max(100)
      .describe('Share of those games `bot` finished with more coins than `opponent`; a tie counts half.'),
  }),
);
export type HeadToHead = z.infer<typeof HeadToHead>;

export const Leaderboard = named(
  'CuLeaderboard',
  z.object({
    updated: z.string().describe('ISO-8601 UTC.'),
    totalGames: z.number().int(),
    lastSubmission: z
      .object({ id: z.string(), botName: z.string(), author: z.string().nullable() })
      .optional()
      .describe('The newest bot in this tournament.'),
    bots: z.array(Bot),
    headToHead: z
      .array(HeadToHead)
      .optional()
      .describe('One entry per pair of bots, in either order. Pairs with too few games are left out.'),
  }),
  'Standings from the latest tournament.',
);
export type Leaderboard = z.infer<typeof Leaderboard>;

export const PendingSubmission = named(
  'CuPendingSubmission',
  z.object({
    id: z.string().regex(/^sub-[0-9a-f-]{36}$/),
    botName: z.string(),
    author: z.string(),
    code: z.string().describe('The bot’s Python source.'),
    submitted: z.string().describe('ISO-8601 UTC.'),
  }),
  'A bot waiting for a tournament.',
);
export type PendingSubmission = z.infer<typeof PendingSubmission>;

export const submit = endpoint({
  method: 'POST',
  path: '/api/camelUpCup/submit',
  summary: 'Enter a bot in the next tournament. Nothing submitted here runs on the site.',
  bodyType: 'multipart/form-data',
  body: z.object({
    botName: BotName,
    author: Author,
    file: z
      .file({ error: 'Attach your bot as a .py file.' })
      .max(MAX_BOT_FILE_BYTES)
      .describe(
        'The bot as Python: a class with a move(player, gamestate) method, standard-library imports from an allow-list, and no exec, eval, open, __import__ or dunder attributes.',
      ),
  }),
  rateLimits: [{ max: 3, windowSeconds: 3600 }],
  notes: [
    'Requests over 64 KB plus 4 KB of form overhead answer 413 before the form is read.',
    'The fast checks on the code report every problem at once, joined in one message.',
  ],
  responses: {
    200: {
      description: 'Queued. Tyler is emailed and runs the tournament by hand.',
      schema: z.object({
        id: z.string().describe('`sub-<uuid>`.'),
        botName: z.string(),
        waiting: z.number().int().describe('Bots now waiting, this one included.'),
      }),
    },
    400: failure('A bad name, author or file, or code that fails the fast checks.'),
    413: failure('The upload is too large.'),
    429: failure('Over the rate limit, or the waiting list (25 bots) is full.'),
    500: failure('Redis failed.'),
  },
});

export const camelUpCup = feature({
  id: 'camel-up-cup',
  title: 'Camel Up Cup',
  page: '/camel-up-cup',
  endpoints: [submit],
  data: [
    data({
      id: 'camel-up-cup-leaderboard',
      title: 'Leaderboard',
      store: 'cdn',
      location: '/images/camel-up/leaderboard.json (bucket key images/camel-up/leaderboard.json)',
      format: 'JSON',
      producer:
        'The tournament runner in the Camel_Up_Cup_2K18 repository, run by hand and uploaded to the CDN bucket.',
      consumers: 'The /camel-up-cup page loader, through CloudFront on the site’s own origin.',
      shared: true,
      notes: [
        'Never put a sample under public/images/camel-up/: the deploy’s image sync would overwrite the live board.',
        'A board that doesn’t fit is logged and the page shows no standings.',
      ],
      schema: Leaderboard,
    }),
    data({
      id: 'camel-up-cup-pending',
      title: 'Waiting bots',
      store: 'redis',
      location: 'camelup:pending',
      format: 'hash: submission id → JSON; at most 25 entries; no expiry (it’s a to-do list)',
      producer: '`POST /api/camelUpCup/submit`',
      consumers:
        '`npm run camel:queue` (scripts/camel-queue.mjs), which pulls the bots and clears them after a tournament, and the `/camel-up-cup` page loader (metadata only — never `code`).',
      schema: PendingSubmission,
    }),
  ],
});
