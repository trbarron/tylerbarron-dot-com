import { z } from 'zod';
import { data, endpoint, failure, feature, named } from './define';

export const MAX_BOT_BYTES = 512 * 1024;
export const MAX_SQUAD_CHARS = 6000;
/** The end of 14 February 2027 in Denver. */
export const ENTRIES_CLOSE = '2027-02-15T07:00:00.000Z';

const BOT_NAME_MESSAGE = 'Bot name must be 1–40 characters and cannot contain slashes.';
const AUTHOR_MESSAGE = 'Your name is required (max 60 characters).';
const CODE_MESSAGE = 'That replacement code is not valid.';
const UNSAFE_NAME_RE = /[/\\]|[\p{Cc}\p{Cf}]/u;

export const PokemonBotName = z
  .string({ error: BOT_NAME_MESSAGE })
  .max(40, { error: BOT_NAME_MESSAGE })
  .refine(
    (name) => {
      const trimmed = name.trim();
      return trimmed.length >= 1 && trimmed !== '.' && trimmed !== '..' && !UNSAFE_NAME_RE.test(trimmed);
    },
    { error: BOT_NAME_MESSAGE },
  )
  .describe('1–40 characters, no slashes or control characters. Stored trimmed.');

export const PokemonAuthor = z
  .string({ error: AUTHOR_MESSAGE })
  .max(60, { error: AUTHOR_MESSAGE })
  .refine((a) => a.trim().length > 0, { error: AUTHOR_MESSAGE })
  .describe('Stored trimmed.');

export const Entry = named(
  'PokemonCupEntry',
  z.object({
    id: z.string().regex(/^entry-[0-9a-f-]{36}$/),
    botName: z.string(),
    author: z.string(),
    squad: z.string().describe('The squad as a Showdown text export.'),
    submitted: z.string().describe('ISO-8601 UTC. When the entry was last sent.'),
    version: z.number().int().describe('1 for a new entry, one more for each replacement.'),
    rules: z.number().int().describe('The rules version on the site when the entry was last sent.'),
    sha256: z.string().describe('Of the bot’s source.'),
    size: z.number().int().describe('Bytes of source.'),
    stored: z.number().int().describe('Bytes the compressed source takes in Redis.'),
    codeHash: z.string().describe('SHA-256 of the replacement code. The code itself is never stored.'),
  }),
  'An entry waiting for the cup.',
);
export type Entry = z.infer<typeof Entry>;

export const submit = endpoint({
  method: 'POST',
  path: '/api/pokemon-cup/submit',
  summary: 'Enter the Pokémon Cup, or replace an entry. Nothing submitted here runs on the site.',
  bodyType: 'multipart/form-data',
  body: z.object({
    botName: PokemonBotName,
    author: PokemonAuthor,
    file: z
      .file({ error: 'Attach your bot as a .py file.' })
      .max(MAX_BOT_BYTES, { error: 'Bot file is too large (max 512 KB).' })
      .describe('The bot as Python, as described in the pokemon-cup-2k27 repository.'),
    squad: z
      .string({ error: 'Paste your squad.' })
      .max(MAX_SQUAD_CHARS, { error: 'That squad is too long.' })
      .describe('Six Pokémon as a Showdown text export.'),
    code: z
      .string()
      .regex(/^([0-9a-f]{32})?$/, { error: CODE_MESSAGE })
      .optional()
      .describe('The replacement code from an earlier entry with the same bot name. Empty for a new entry.'),
  }),
  rateLimits: [{ max: 10, windowSeconds: 3600 }],
  notes: [
    'Entries close at the end of 14 February 2027 in Denver.',
    'The site checks what it can quickly. `cup.py check` and `cup.py squad` in the cup repository are the full checks.',
  ],
  responses: {
    200: {
      description: 'Entered. Tyler is emailed.',
      schema: z.object({
        id: z.string(),
        botName: z.string(),
        code: z.string().describe('Needed to replace this entry. Shown once.'),
        replaced: z.boolean(),
      }),
    },
    400: failure('A bad field, or a bot or squad that fails the fast checks.'),
    403: failure('Entries are closed, or the replacement code is wrong.'),
    409: failure('Another entry has that bot name.'),
    413: failure('The upload is too large.'),
    429: failure('Over the rate limit, or there is no room for more entries.'),
    500: failure('Redis failed.'),
  },
});

export const pokemonCup = feature({
  id: 'pokemon-cup',
  title: 'Pokémon Cup',
  page: '/pokemon-cup',
  endpoints: [submit],
  data: [
    data({
      id: 'pokemon-cup-entries',
      title: 'Entries',
      store: 'redis',
      location: 'pokemoncup:entries',
      format: 'hash: lowercase bot name → JSON; at most 40 entries; no expiry',
      producer: '`POST /api/pokemon-cup/submit`',
      consumers:
        '`npm run pokemon:queue` (scripts/pokemon-queue.mjs), and the `/pokemon-cup` page loader (names and dates only).',
      notes: [
        'The source is in a second hash, `pokemoncup:bots`: lowercase bot name → base64 of the gzipped file. One script writes both.',
      ],
      schema: Entry,
    }),
  ],
});
