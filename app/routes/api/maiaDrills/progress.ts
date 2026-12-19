// API Route: Maia Drills progress, shared by every device drilling a deck.
//
// GET    /api/maiaDrills/progress?deck=xx                    -> { completed }  the completed card ids
// POST   /api/maiaDrills/progress { deck, completed: [ids] }  -> { completed }  mark cards completed
// DELETE /api/maiaDrills/progress?deck=xx                    -> { completed: [] }  reset the deck
//
// Completion is sticky: a card stays completed until a reset, however many
// sessions answer it afterwards. See markCompleted in decks.server.ts.
// Contract: app/contracts/maiaDrills.ts.

import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { markProgress, readProgress, resetProgress } from '~/contracts/maiaDrills';
import { methodNotAllowed, parse, parseQuery, reply } from '~/utils/contract.server';
import { loadCompleted, markCompleted, resetCompleted } from '~/utils/maiaDrills/decks.server';
import { checkRateLimit } from '~/utils/rateLimit.server';

const GONE = 'That deck has expired or never existed.';
const NO_STORE = { 'Cache-Control': 'no-store' };

type ProgressEndpoint = typeof readProgress | typeof markProgress | typeof resetProgress;

function tooMany(endpoint: ProgressEndpoint, retryAfter: number) {
  return reply(endpoint, 429, { error: 'Too many requests. Try again later.' }, { 'Retry-After': String(retryAfter) });
}

function unavailable(endpoint: ProgressEndpoint, what: string, error: unknown) {
  console.error(`maiaDrills: failed to ${what} progress`, error);
  return reply(endpoint, 503, { error: 'Could not reach progress right now.' });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const query = parseQuery(readProgress.query, request);
  if (!query.ok) return reply(readProgress, 400, { error: query.error });
  const { deck } = query.data;

  const limit = await checkRateLimit(request, 'maiaDrills', 'read', readProgress.rateLimits[0]);
  if (!limit.allowed) return tooMany(readProgress, limit.retryAfter);
  try {
    const completed = await loadCompleted(deck);
    if (!completed) return reply(readProgress, 404, { error: GONE });
    return reply(readProgress, 200, { completed }, NO_STORE);
  } catch (error) {
    return unavailable(readProgress, 'read', error);
  }
}

export async function action({ request }: ActionFunctionArgs) {
  if (request.method === 'DELETE') return handleReset(request);
  if (request.method !== 'POST') return methodNotAllowed();

  const limit = await checkRateLimit(request, 'maiaDrills', 'progress', markProgress.rateLimits[0]);
  if (!limit.allowed) return tooMany(markProgress, limit.retryAfter);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return reply(markProgress, 400, { error: 'Body must be valid JSON.' });
  }
  const body = parse(markProgress.body, raw);
  if (!body.ok) return reply(markProgress, 400, { error: body.error });

  try {
    const result = await markCompleted(body.data.deck, body.data.completed);
    if (result.outcome === 'not-found') return reply(markProgress, 404, { error: GONE });
    if (result.outcome === 'full') {
      return reply(markProgress, 409, { error: 'This deck’s progress is full. Reset it to start again.' });
    }
    return reply(markProgress, 200, { completed: result.completed }, NO_STORE);
  } catch (error) {
    return unavailable(markProgress, 'save', error);
  }
}

async function handleReset(request: Request) {
  const limit = await checkRateLimit(request, 'maiaDrills', 'reset', resetProgress.rateLimits[0]);
  if (!limit.allowed) return tooMany(resetProgress, limit.retryAfter);

  const query = parseQuery(resetProgress.query, request);
  if (!query.ok) return reply(resetProgress, 400, { error: query.error });
  try {
    if ((await resetCompleted(query.data.deck)) === 'not-found') return reply(resetProgress, 404, { error: GONE });
    return reply(resetProgress, 200, { completed: [] }, NO_STORE);
  } catch (error) {
    return unavailable(resetProgress, 'reset', error);
  }
}
