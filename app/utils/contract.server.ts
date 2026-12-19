/**
 * Holding API routes to their contracts (`app/contracts/`): parse what comes in with the
 * endpoint's schemas, and answer through `reply()`, whose body type is the schema for that status.
 *
 * Under Vitest every reply is also checked against its schema at runtime, and tests/setup.ts fails
 * the test that produced a mismatch, so the API tests double as contract tests. In development a
 * mismatch is logged. In production nothing is checked: the types already were.
 */

import { z } from 'zod';
import type { Endpoint } from '~/contracts/define';

export type Parsed<T> = { ok: true; data: T } | { ok: false; error: string };

/** Validate a value; on failure, the first problem's message (the schemas set them per field). */
export function parse<S extends z.ZodType>(schema: S, input: unknown): Parsed<z.output<S>> {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };
  return { ok: false, error: result.error.issues[0]?.message ?? 'Invalid request.' };
}

/** A request's query string as an object: the first value of each name, empty values left out. */
export function queryOf(request: Request): Record<string, string> {
  const query: Record<string, string> = {};
  for (const [name, value] of new URL(request.url).searchParams) {
    if (value !== '' && !(name in query)) query[name] = value;
  }
  return query;
}

export function parseQuery<S extends z.ZodType>(schema: S, request: Request): Parsed<z.output<S>> {
  return parse(schema, queryOf(request));
}

/**
 * Read stored JSON that another program (or an older deploy) wrote, against its data contract.
 * A value that doesn't fit is logged with what's wrong and read as null, so the caller treats it
 * as missing instead of failing somewhere further on.
 */
export function readStored<S extends z.ZodType>(
  schema: S,
  json: string | null | undefined,
  what: string,
): z.output<S> | null {
  if (json === null || json === undefined) return null;
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    console.error(`${what} is not JSON`);
    return null;
  }
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  console.error(`${what} doesn't fit its contract:\n${z.prettifyError(result.error)}`);
  return null;
}

type StatusOf<E extends Endpoint> = Extract<keyof E['responses'], number>;
export type ReplyBody<E extends Endpoint, S extends StatusOf<E>> = z.input<E['responses'][S]['schema']>;

/** Answer with JSON, typed against the endpoint's schema for that status. */
export function reply<E extends Endpoint, S extends StatusOf<E>>(
  endpoint: E,
  status: S,
  body: ReplyBody<E, S>,
  headers?: HeadersInit,
): Response {
  checkReply(endpoint, status, body);
  return Response.json(body, { status, headers });
}

/** A method the route doesn't serve. Not part of any contract: every route answers it the same way. */
export function methodNotAllowed(message = 'Method not allowed', headers?: HeadersInit): Response {
  return Response.json({ error: message }, { status: 405, headers });
}

declare global {
  var __apiContractViolations: string[] | undefined;
}

function checkReply(endpoint: Endpoint, status: number, body: unknown) {
  const mode = process.env.NODE_ENV;
  if (mode !== 'test' && mode !== 'development') return;
  const spec = endpoint.responses[status];
  const where = `${endpoint.method} ${endpoint.path} → ${status}`;
  // What the client receives: JSON drops undefined fields and turns dates into strings.
  const wire: unknown = body === undefined ? undefined : JSON.parse(JSON.stringify(body));
  const result = spec?.schema.safeParse(wire);
  if (result?.success) return;
  const problem = result ? z.prettifyError(result.error) : 'status not in the contract';
  const message = `${where} broke its contract:\n${problem}`;
  if (mode === 'test') (globalThis.__apiContractViolations ??= []).push(message);
  else console.warn(message);
}
