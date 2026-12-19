import { z } from 'zod';
import { data, endpoint, failure, feature, intParam, named, tooMany } from './define';

/**
 * The scale ids a card may rate. This list is the validation authority —
 * `posts/mediaFormatAppreciationProfile.mdx` carries its own copy for rendering. Adding a category
 * means editing both, and an id that appears only in the post will be rejected here.
 */
export const SCALE_IDS = [
  'movies',
  'tv',
  'tv.reality',
  'liveSports',
  'music',
  'music.recent',
  'books',
  'books.fiction',
  'books.nonfiction',
  'theater',
  'theater.musicals',
  'theater.plays',
  'poetry',
  'shortForm',
  'longForm',
  'podcasts',
  'podcasts.scripted',
  'podcasts.unscripted',
] as const;
export type ScaleId = (typeof SCALE_IDS)[number];

/** Only top-level scales take a note. */
export const NOTE_IDS = SCALE_IDS.filter((id) => !id.includes('.'));

/** The sliders move in tenths. */
export const SCORE_STEP = 10;
export const MAX_NOTE_LENGTH = 280;
export const MAX_NAME_LENGTH = 40;
export const MAX_BODY_BYTES = 8 * 1024;
export const PUBLIC_PAGE_MAX = 50;
export const DEFAULT_PAGE = 25;

/** The record key an issue sits under (scale ids contain dots, so it's the whole last segment). */
const keyOf = (iss: { path?: PropertyKey[] }) => String(iss.path?.at(-1));

/** Zod's partialRecord emits `unrecognized_keys` at runtime though its TS union omits it. */
const unrecognizedKey = (iss: unknown): string | undefined => {
  if (typeof iss === 'object' && iss !== null && 'code' in iss && iss.code === 'unrecognized_keys' && 'keys' in iss) {
    const keys = (iss as { keys: unknown }).keys;
    if (Array.isArray(keys) && typeof keys[0] === 'string') return keys[0];
  }
  return undefined;
};

/**
 * Collapse a name to one line of display text. Control characters and newlines become spaces
 * rather than errors: the name is only rendered as text, never used as a key or in a URL.
 */
export function cleanName(value: string): string {
  return (
    value
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

const Score = z
  .number({ error: (iss) => `Scale "${keyOf(iss)}" must be a multiple of ${SCORE_STEP} from 0 to 100.` })
  .int()
  .min(0)
  .max(100)
  .multipleOf(SCORE_STEP);

/** What the post sends. Unknown scales and notes are rejected rather than dropped. */
export const ResultInput = z.object(
  {
    scores: z
      .partialRecord(z.enum(SCALE_IDS), Score, {
        error: (iss) => {
          const bad = unrecognizedKey(iss);
          return bad ? `Unknown scale "${bad}".` : 'Missing "scores" object.';
        },
      })
      .refine((scores) => Object.keys(scores).length > 0, { error: 'Rate at least one scale before sharing.' }),
    notes: z
      .partialRecord(
        z.enum(NOTE_IDS),
        z
          .string({ error: (iss) => `Note "${keyOf(iss)}" must be a string.` })
          .trim()
          .max(MAX_NOTE_LENGTH, { error: (iss) => `Note "${keyOf(iss)}" exceeds ${MAX_NOTE_LENGTH} characters.` }),
        {
          error: (iss) => {
            const bad = unrecognizedKey(iss);
            return bad ? `Unknown note "${bad}".` : '"notes" must be an object.';
          },
        },
      )
      .optional()
      .describe('Trimmed; empty notes are dropped.'),
    broadcaster: z
      .boolean({ error: '"broadcaster" must be true or false.' })
      .optional()
      .describe('The one yes/no follow-up: do you have a favorite broadcaster?'),
    isPublic: z
      .boolean({ error: '"isPublic" must be true or false.' })
      .optional()
      .describe('List the card under the post.'),
    name: z
      .string({ error: '"name" must be a string.' })
      .transform(cleanName)
      .pipe(z.string().max(MAX_NAME_LENGTH, { error: `Name must be ${MAX_NAME_LENGTH} characters or fewer.` }))
      .optional()
      .describe(
        `A display label, never an identity. Control characters and runs of whitespace become one space; at most ${MAX_NAME_LENGTH} characters after that; empty means none.`,
      ),
  },
  { error: 'Body must be an object.' },
);
export type ResultInput = z.output<typeof ResultInput>;

export const CardId = z
  .string({ error: 'Missing or malformed id.' })
  .regex(/^[a-z2-9]{10}$/, { error: 'Missing or malformed id.' })
  .describe('10 characters of base32 without l, o, 0 or 1.');

export const EditToken = z
  .string()
  .regex(/^[A-Za-z0-9_-]{16,128}$/)
  .describe('The secret `POST` returned. Only its SHA-256 is stored.');

/**
 * A stored card. Read leniently — validation runs on write, so a rule tightened later, or a scale
 * removed from the post, mustn't make an old link unreadable.
 */
export const MpResult = named(
  'MpResult',
  z.looseObject({
    v: z.literal(1).describe('Payload version, so a future scale change can migrate old cards.'),
    name: z.string().optional(),
    scores: z.record(z.string(), z.number()).describe('Scale id → 0–100.'),
    notes: z.record(z.string(), z.string()).describe('Scale id → note.'),
    broadcaster: z.boolean().optional(),
    isPublic: z.boolean().optional(),
    savedAt: z.string().describe('ISO-8601; when the card was first saved. Edits keep it.'),
    updatedAt: z.string().optional().describe('ISO-8601; set once the author has changed something.'),
  }),
  'A shared Media Format Appreciation Profile card.',
);
export type MpResult = z.infer<typeof MpResult>;

export const PublicCard = named('MpPublicCard', z.object({ id: z.string(), result: MpResult }));
export type PublicCard = z.infer<typeof PublicCard>;

const BODY_LIMIT_NOTE = `Bodies over ${MAX_BODY_BYTES / 1024} KB answer 413 before they're parsed.`;

export const share = endpoint({
  method: 'POST',
  path: '/api/mediaProfile/share',
  summary: 'Save a card. Returns its id and the secret that lets this browser edit it.',
  body: ResultInput,
  rateLimits: [{ max: 20, windowSeconds: 3600 }],
  notes: [BODY_LIMIT_NOTE],
  responses: {
    201: {
      description: 'Saved.',
      schema: z.object({ id: CardId, editToken: z.string().describe('Shown once. Keep it to edit the card.') }),
    },
    400: failure('Not JSON, or a result that breaks a rule above.'),
    413: failure('The body is too large.'),
    429: tooMany(),
    503: failure('Redis failed.'),
  },
});

export const update = endpoint({
  method: 'PUT',
  path: '/api/mediaProfile/share',
  summary: 'Replace a card you saved. The first save time is kept.',
  body: ResultInput.extend({ id: CardId, editToken: EditToken }),
  auth: 'The `editToken` `POST` returned for this card.',
  rateLimits: [{ max: 30, windowSeconds: 3600 }],
  notes: [BODY_LIMIT_NOTE, 'A malformed token and a wrong one get the same 403.'],
  responses: {
    200: { description: 'Saved.', schema: z.object({ id: CardId }) },
    400: failure('Not JSON, a bad id, or a result that breaks a rule.'),
    403: failure('The token doesn’t match.'),
    404: failure('No card has that id (it expired or never existed).'),
    413: failure('The body is too large.'),
    429: tooMany(),
    503: failure('Redis failed.'),
  },
});

export const read = endpoint({
  method: 'GET',
  path: '/api/mediaProfile/share',
  summary: 'Read a card. Reading pushes its expiry back out to two years.',
  query: z.object({ id: CardId }),
  rateLimits: [{ max: 120, windowSeconds: 60 }],
  cache: 'no-store',
  notes: ['A malformed id is rejected before the rate limit.'],
  responses: {
    200: {
      description: 'The card. It never includes the edit token or its hash.',
      schema: z.object({ result: MpResult }),
    },
    400: failure('A missing or malformed id.'),
    404: failure('No card has that id, or the stored one is unreadable.'),
    429: tooMany(),
    503: failure('Redis failed.'),
  },
});

export const list = endpoint({
  method: 'GET',
  path: '/api/mediaProfile/public',
  summary: 'The cards their authors chose to list, newest first.',
  query: z.object({
    limit: intParam('')
      .pipe(z.number().positive())
      .transform((n) => Math.min(n, PUBLIC_PAGE_MAX))
      .optional()
      .catch(undefined)
      .describe(`1–${PUBLIC_PAGE_MAX}, default ${DEFAULT_PAGE}. More is capped; anything else counts as missing.`),
    t: z.string().optional().describe('Ignored. The post adds a one-off value to miss the cache after an edit.'),
  }),
  rateLimits: [{ max: 60, windowSeconds: 60 }],
  cache: 'public, max-age=60',
  responses: {
    200: { description: 'The cards.', schema: z.object({ cards: z.array(PublicCard) }) },
    429: tooMany(),
    503: failure('Redis failed.'),
  },
});

export const mediaProfile = feature({
  id: 'media-profile',
  title: 'Media Format Appreciation Profile',
  page: '/blog/mediaFormatAppreciationProfile',
  endpoints: [share, update, read, list],
  data: [
    data({
      id: 'media-profile-result',
      title: 'Card',
      store: 'redis',
      location: 'mediaProfile:result:{id}',
      format: 'JSON string',
      producer: '`POST` and `PUT /api/mediaProfile/share`',
      consumers: '`GET /api/mediaProfile/share` and `/api/mediaProfile/public`',
      ttl: 'Two years, sliding: every read and every listing resets it.',
      schema: MpResult,
    }),
    data({
      id: 'media-profile-edit',
      title: 'Edit token',
      store: 'redis',
      location: 'mediaProfile:edit:{id}',
      format: 'string: hex SHA-256 of the edit token, compared in constant time',
      producer: '`POST /api/mediaProfile/share`',
      consumers: '`PUT /api/mediaProfile/share`',
      ttl: 'Same as the card, refreshed with it.',
    }),
    data({
      id: 'media-profile-public',
      title: 'Listed cards',
      store: 'redis',
      location: 'mediaProfile:public',
      format: 'sorted set: card id scored by `savedAt` in ms; the newest 200 are kept',
      producer: '`POST` and `PUT /api/mediaProfile/share` (a `PUT` with `isPublic` off removes the id)',
      consumers: '`GET /api/mediaProfile/public`',
      notes: [
        'The card’s own `isPublic` is the authority. Ids whose card expired or was unlisted are removed as the listing finds them.',
      ],
    }),
  ],
});
