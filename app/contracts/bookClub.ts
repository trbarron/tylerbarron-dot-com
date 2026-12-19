import { z } from 'zod';
import { ApiError, data, endpoint, epochMs, feature, named } from './define';

/** Trimmed, inner whitespace collapsed, 1–`max` characters, no control characters. */
export const cleanText = (max: number) => {
  const length = `Please use between 1 and ${max} characters.`;
  return z
    .string({ error: 'Please enter text.' })
    .transform((v) => v.trim().replace(/\s+/g, ' '))
    .pipe(
      z
        .string()
        .min(1, { error: length })
        .max(max, { error: length })
        .refine((t) => ![...t].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127), { error: length }),
    )
    .describe(`1–${max} characters once trimmed; inner whitespace collapses to one space.`);
};

const ALLOWANCE = 'Set each vote allowance to 0–30, with at least one vote in total.';
const allowance = z
  .number({ error: ALLOWANCE })
  .int({ error: ALLOWANCE })
  .min(0, { error: ALLOWANCE })
  .max(30, { error: ALLOWANCE });
const BOOKS = 'Add between 3 and 30 books.';

export const CreatePoll = z
  .object({
    kind: z.literal('create'),
    title: cleanText(120),
    books: z
      .array(cleanText(200), { error: BOOKS })
      .min(3, { error: BOOKS })
      .max(30, { error: BOOKS })
      .refine((books) => new Set(books.map((b) => b.normalize('NFKC').toLowerCase())).size === books.length, {
        error: 'Each book must be different.',
      }),
    upVotes: allowance.default(2),
    downVotes: allowance.default(1),
    allowMultipleVotes: z
      .boolean({ error: 'Invalid multiple-vote setting.' })
      .default(false)
      .describe('Several votes on one book.'),
  })
  .refine((v) => v.upVotes + v.downVotes > 0, { error: ALLOWANCE });
export type NewPoll = z.output<typeof CreatePoll>;

export const JoinPoll = z.object({ kind: z.literal('join'), id: z.string(), name: cleanText(40) });

export const Ballot = named(
  'BcBallot',
  z.object({ up: z.array(z.string()).max(30), down: z.array(z.string()).max(30) }),
  'Book ids voted up and down.',
);
export type Ballot = z.infer<typeof Ballot>;

/** Already-open tabs from before several downvotes send `down` as one id. */
export const BallotInput = z
  .object(
    {
      up: z.array(z.string()).max(30),
      down: z
        .union([z.string().transform((id) => [id]), z.array(z.string()).max(30)])
        .describe('An id is read as a list of one.'),
    },
    { error: 'Invalid ballot.' },
  )
  .transform((b): Ballot => ({ up: b.up, down: b.down }));

export const VotePoll = z.object({ kind: z.literal('vote'), id: z.string(), ballot: BallotInput });
export const ClosePoll = z.object({ kind: z.literal('close'), id: z.string() });

const Book = z.object({ id: z.string().describe('"1", "2", … in list order.'), title: z.string() });

export const PollView = named(
  'BcPollView',
  z.object({
    id: z.string(),
    title: z.string(),
    books: z.array(Book),
    upVotes: z.number().int(),
    downVotes: z.number().int(),
    allowMultipleVotes: z.boolean(),
    expiresAt: epochMs(),
    closed: z.boolean(),
    host: z.boolean().describe('The bearer token is the host’s.'),
    self: z
      .object({ name: z.string(), ballot: Ballot.nullable() })
      .nullable()
      .describe('The bearer’s voter, if they joined.'),
    participants: z
      .array(z.object({ name: z.string(), locked: z.boolean() }))
      .optional()
      .describe('Host only.'),
    results: z
      .array(Book.extend({ up: z.number().int(), down: z.number().int(), score: z.number().int() }))
      .optional()
      .describe('Once closed: books by score, then list order.'),
  }),
  'A vote as the bearer may see it.',
);
export type PollView = z.infer<typeof PollView>;

const HEADERS = 'Every answer is `no-store`, `X-Robots-Tag: noindex, nofollow` and `Referrer-Policy: no-referrer`.';
const fail = (description: string) => ({ description, schema: ApiError });

const PollId = z.string().regex(/^[a-f0-9]{24}$/);

export const read = endpoint({
  method: 'GET',
  path: '/api/bookClub/poll',
  summary: 'A vote, as the bearer may see it.',
  auth: 'Optional `Authorization: Bearer <token>`: a voter’s or the host’s token (64 hex characters).',
  query: z.object({ id: PollId.describe('From the invite link.') }),
  cache: 'no-store',
  notes: [HEADERS],
  responses: {
    200: { description: 'The vote.', schema: PollView },
    403: fail('A malformed token.'),
    404: fail('A bad id, or the vote expired (30 days after it was made).'),
    503: fail('Redis failed.'),
  },
});

export const act = endpoint({
  method: 'POST',
  path: '/api/bookClub/poll',
  summary: 'Create a vote, join it, cast a ballot, or close it.',
  auth: '`Authorization: Bearer <token>` for everything but `create`: the voter’s token (64 hex characters the browser makes and keeps), or the host token for `close`.',
  body: z.discriminatedUnion('kind', [CreatePoll, JoinPoll, VotePoll, ClosePoll]),
  rateLimits: [
    { max: 10, windowSeconds: 3600, per: 'IP address, for `create`' },
    { max: 120, windowSeconds: 3600, per: 'IP address and kind, for the others' },
  ],
  notes: [
    HEADERS,
    'Bodies over 16,000 characters answer 413.',
    'A ballot locks: a voter votes once, within the vote’s allowances.',
  ],
  responses: {
    200: { description: 'The vote after the change.', schema: PollView },
    201: {
      description: 'Created. Keep `hostToken`: it is the only way to close the vote or see who voted.',
      schema: z.object({ id: PollId, hostToken: z.string().regex(/^[a-f0-9]{64}$/) }),
    },
    400: fail('Not JSON, bad text, a bad allowance or ballot, or an unknown kind.'),
    403: fail('A missing or wrong token.'),
    404: fail('A bad id, or the vote expired.'),
    409: fail('Closed, a name in use, 100 voters already, or the ballot is already in.'),
    413: fail('The body is too large.'),
    429: { ...fail('Over the rate limit.'), headers: { 'Retry-After': 'Seconds to wait.' } },
    503: fail('Redis failed.'),
  },
});

export const bookClub = feature({
  id: 'book-club',
  title: 'Book club',
  page: '/book-club (unlisted)',
  doc: 'docs/book-club.md',
  endpoints: [read, act],
  data: [
    data({
      id: 'book-club-session',
      title: 'Browser session',
      store: 'browser',
      location: 'localStorage bookClub:host:{id}, bookClub:voter:{id}',
      format: 'string: the host token (from the link’s #host= fragment) or this voter’s random token',
      producer: 'utils/bookClub/session.ts',
      consumers: 'The book club pages, as the bearer token.',
    }),
    data({
      id: 'book-club-poll',
      title: 'Vote',
      store: 'redis',
      location: 'bookClub:poll:{id}',
      format:
        'JSON string; changed only by one Lua script (MUTATE_SCRIPT), so concurrent writes can’t overwrite each other',
      producer: '`POST /api/bookClub/poll`',
      consumers: 'Both book club routes.',
      ttl: '30 days from creation (writes keep the TTL)',
      notes: ['Tokens are stored as SHA-256 hashes: `hostHash`, and voters keyed by their token’s hash.'],
      schema: z.object({
        id: z.string(),
        title: z.string(),
        books: z.array(Book),
        upVotes: z.number().int().optional().describe('Absent on early votes: 2.'),
        downVotes: z.number().int().optional().describe('Absent on early votes: 1.'),
        allowMultipleVotes: z.boolean().optional(),
        expiresAt: epochMs(),
        closed: z.boolean(),
        hostHash: z.string(),
        voters: z.record(
          z.string().describe('SHA-256 of the voter’s token.'),
          z.object({
            name: z.string(),
            nameKey: z.string().describe('NFKC, lower case: one name per vote.'),
            joinedAt: epochMs(),
            ballot: z
              .union([
                z.string(),
                z.object({ up: z.array(z.string()), down: z.union([z.string(), z.array(z.string())]) }),
              ])
              .nullable()
              .describe('The ballot’s JSON text (as the script stores it), an older object, or null before voting.'),
          }),
        ),
      }),
    }),
  ],
});
