/**
 * The vocabulary every contract in this folder is written in. A contract says what crosses a
 * boundary: an HTTP request and its responses, or data that one program writes and another reads
 * (a Redis key, a CDN file, a third-party endpoint). The schemas are the source of truth: routes
 * validate with them, `reply()` types responses against them, tests check real responses against
 * them, and `docs/api.md` is generated from them (`npm run docs:api`).
 *
 * Contracts are isomorphic: zod and other contracts only, never server code. Browser code imports
 * their types (`import type`), never their values, so zod stays out of the client bundle.
 */

import { z } from 'zod';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** A fixed-window limit per client IP, as `checkRateLimit` in `utils/rateLimit.server.ts` applies it. */
export interface RateLimit {
  max: number;
  windowSeconds: number;
  /** What the count is kept per, when it isn't the client IP. */
  per?: string;
}

export interface ResponseSpec {
  description: string;
  schema: z.ZodType;
  /** Response headers worth knowing, such as Retry-After. */
  headers?: Record<string, string>;
}

export interface Endpoint {
  method: HttpMethod;
  /** As in `app/routes.ts`, with a leading slash. */
  path: `/api/${string}`;
  summary: string;
  /** Query parameters. Values arrive as strings; an empty parameter counts as missing. */
  query?: z.ZodType;
  body?: z.ZodType;
  /** Default `application/json`. */
  bodyType?: 'application/json' | 'multipart/form-data';
  /** Who may call it and how they prove it, when it isn't anyone. */
  auth?: string;
  rateLimits?: readonly RateLimit[];
  /** The Cache-Control header on a success. */
  cache?: string;
  notes?: readonly string[];
  responses: Record<number, ResponseSpec>;
}

/** Where data lives when it isn't an HTTP response of this site. */
export type DataStore = 'redis' | 'cdn' | 'repo' | 'third-party' | 'dynamodb' | 'browser';

export interface DataContract {
  /** Kebab-case; names the JSON Schema file for contracts shared with another system. */
  id: string;
  title: string;
  store: DataStore;
  /** The key pattern, URL or path. `{name}` marks a variable part. */
  location: string;
  /** How the value is stored: "JSON string", "gzipped JSON", "hash", "sorted set", … */
  format: string;
  producer: string;
  consumers: string;
  ttl?: string;
  /** True when a program outside this repository writes or reads it: its JSON Schema is published. */
  shared?: boolean;
  notes?: readonly string[];
  /** The value's shape. Omitted for plain counters and markers whose format says it all. */
  schema?: z.ZodType;
}

export interface FeatureContract {
  /** The project's commit scope (commitlint.config.js), or a shared name. */
  id: string;
  title: string;
  page?: string;
  /** The feature's own doc, for the reasoning behind the contract. */
  doc?: string;
  endpoints: readonly Endpoint[];
  data: readonly DataContract[];
}

export const endpoint = <E extends Endpoint>(spec: E): E => spec;
export const data = (spec: DataContract): DataContract => spec;
export const feature = (spec: FeatureContract): FeatureContract => spec;

/** Name a schema: docs and OpenAPI list it once under this name and refer to it elsewhere. */
export function named<S extends z.ZodType>(id: string, schema: S, description?: string): S {
  return schema.meta(description ? { id, description } : { id });
}

/** The body of every failed request. */
export const ApiError = named(
  'ApiError',
  z.object({ error: z.string().describe('A message fit to show the person.') }),
  'What every failed request answers with.',
);

export const failure = (description: string): ResponseSpec => ({ description, schema: ApiError });

/** The 429 a fixed-window limit answers with, Retry-After in seconds. */
export const tooMany = (description = 'Over the rate limit.'): ResponseSpec => ({
  description,
  schema: ApiError,
  headers: { 'Retry-After': 'Seconds until the window resets.' },
});

/** A calendar day, `YYYY-MM-DD`. */
export const isoDate = (error = 'Invalid date format. Use YYYY-MM-DD.') =>
  z.string({ error }).regex(/^\d{4}-\d{2}-\d{2}$/, { error });

/** Milliseconds since the Unix epoch; `note` adds to the description. */
export const epochMs = (note?: string) =>
  z
    .number()
    .int()
    .describe(note ? `ms since the epoch; ${note}` : 'ms since the epoch');

/** A string query parameter holding a whole number. */
export const intParam = (error: string) =>
  z
    .string({ error })
    .regex(/^-?\d+$/, { error })
    .transform(Number)
    .pipe(z.number().int());
