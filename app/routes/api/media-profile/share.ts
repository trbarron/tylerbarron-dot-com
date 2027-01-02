// Edit tokens separate PUT from POST: minted and returned once on save, kept
// only by the saving browser so a share link grants read access, never write.

import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { CardId, EditToken, read, share, update } from '~/contracts/media-profile';
import {
  MAX_BODY_BYTES,
  loadResult,
  saveResult,
  updateResult,
  validateResult,
} from '~/features/media-profile/server/share.server';
import { checkRateLimit } from '~/utils/rate-limit.server';
import { methodNotAllowed, parse, parseQuery, reply } from '~/utils/contract.server';

/** Read as text first so oversized bodies are rejected before JSON.parse. */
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
    // Editable cards must not be cached or authors would edit stale copies after saving.
    return reply(read, 200, { result }, { 'Cache-Control': 'no-store' });
  } catch (error) {
    console.error('mediaProfile: failed to load result', error);
    return reply(read, 503, { error: 'Could not load that result right now.' });
  }
}
