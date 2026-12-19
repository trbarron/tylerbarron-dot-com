// API Route: Media Format Appreciation Profile shared results
//
// POST /api/mediaProfile/share        -> { id, editToken }  save a result
// PUT  /api/mediaProfile/share        -> { id }             replace one you own
// GET  /api/mediaProfile/share?id=xx  -> { result }         read one back
//
// All three live in one route because they are verbs on one resource and
// React Router gives a route a loader and an action for exactly that.
//
// The edit token is what separates PUT from POST: it is minted once, returned
// once, and kept only by the browser that saved the card. Holding the share
// link gets you the read, never the write. Contract: app/contracts/mediaProfile.ts.

import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { CardId, EditToken, read, share, update } from '~/contracts/mediaProfile';
import {
  MAX_BODY_BYTES,
  loadResult,
  saveResult,
  updateResult,
  validateResult,
} from '~/utils/mediaProfile/share.server';
import { checkRateLimit } from '~/utils/rateLimit.server';
import { methodNotAllowed, parse, parseQuery, reply } from '~/utils/contract.server';

/**
 * Read and parse the body, returning a Response instead when it is too large
 * or not JSON. Reading as text first means an oversized body is rejected
 * before anything tries to parse it.
 */
async function readJsonBody(
  endpoint: typeof share | typeof update,
  request: Request,
): Promise<{ body: unknown } | { error: Response }> {
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) {
    return { error: reply(endpoint, 413, { error: 'Result is too large.' }) };
  }
  try {
    return { body: JSON.parse(raw) };
  } catch {
    return { error: reply(endpoint, 400, { error: 'Body must be valid JSON.' }) };
  }
}

export async function action({ request }: ActionFunctionArgs) {
  if (request.method === 'PUT') return handleUpdate(request);
  if (request.method !== 'POST') return methodNotAllowed();

  const limit = await checkRateLimit(request, 'mediaProfile', 'share', share.rateLimits[0]);
  if (!limit.allowed) {
    return reply(
      share,
      429,
      { error: 'Too many results saved from this address. Try again later.' },
      { 'Retry-After': String(limit.retryAfter) },
    );
  }

  const parsed = await readJsonBody(share, request);
  if ('error' in parsed) return parsed.error;

  const validated = validateResult(parsed.body);
  if (!validated.ok) return reply(share, 400, { error: validated.error });

  try {
    const { id, editToken } = await saveResult(validated.value);
    return reply(share, 201, { id, editToken });
  } catch (error) {
    console.error('mediaProfile: failed to save result', error);
    return reply(share, 503, { error: 'Could not save your result right now.' });
  }
}

async function handleUpdate(request: Request) {
  const limit = await checkRateLimit(request, 'mediaProfile', 'edit', update.rateLimits[0]);
  if (!limit.allowed) {
    return reply(
      update,
      429,
      { error: 'Too many edits from this address. Try again later.' },
      { 'Retry-After': String(limit.retryAfter) },
    );
  }

  const parsed = await readJsonBody(update, request);
  if ('error' in parsed) return parsed.error;

  const { id: rawId, editToken: rawToken } = (parsed.body ?? {}) as Record<string, unknown>;
  const id = parse(CardId, rawId);
  if (!id.ok) return reply(update, 400, { error: id.error });
  const editToken = parse(EditToken, rawToken);
  if (!editToken.ok) {
    // Shape-only: a token of the wrong form never reaches the compare, and the
    // message stays the same as a wrong one so neither is distinguishable.
    return reply(update, 403, { error: 'That card is not yours to edit.' });
  }

  const validated = validateResult(parsed.body);
  if (!validated.ok) return reply(update, 400, { error: validated.error });

  try {
    const outcome = await updateResult(id.data, editToken.data, validated.value);
    if (outcome === 'not-found') {
      return reply(update, 404, { error: 'That card has expired or never existed.' });
    }
    if (outcome === 'forbidden') {
      return reply(update, 403, { error: 'That card is not yours to edit.' });
    }
    return reply(update, 200, { id: id.data });
  } catch (error) {
    console.error('mediaProfile: failed to update result', error);
    return reply(update, 503, { error: 'Could not save your changes right now.' });
  }
}

export async function loader({ request }: LoaderFunctionArgs) {
  // Shape-check before Redis: a malformed id is a 400, and costs no round trip.
  const query = parseQuery(read.query, request);
  if (!query.ok) return reply(read, 400, { error: query.error });
  const { id } = query.data;

  const limit = await checkRateLimit(request, 'mediaProfile', 'read', read.rateLimits[0]);
  if (!limit.allowed) {
    return reply(read, 429, { error: 'Too many requests.' }, { 'Retry-After': String(limit.retryAfter) });
  }

  try {
    const result = await loadResult(id);
    if (!result) {
      return reply(read, 404, { error: 'That result has expired or never existed.' });
    }
    // Cards are editable now, so a cached copy is a wrong copy: an author who
    // just saved would be handed their old answers to edit again. One read
    // per page load is not worth caching against that.
    return reply(read, 200, { result }, { 'Cache-Control': 'no-store' });
  } catch (error) {
    console.error('mediaProfile: failed to load result', error);
    return reply(read, 503, { error: 'Could not load that result right now.' });
  }
}
