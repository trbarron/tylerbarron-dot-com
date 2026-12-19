// API Route: Maia Drills decks
//
// POST /api/maiaDrills/decks                        -> { id, editToken }  save a deck
// GET  /api/maiaDrills/decks?id=xx                  -> { deck, completed } read one back, with its progress
// GET  /api/maiaDrills/decks                        -> { decks }          the global favorites list, each with
//                                                                        its completed count
// PUT  /api/maiaDrills/decks  { id, editToken, favorite } -> { id, favorite }
// PATCH /api/maiaDrills/decks { id, editToken, cards, stats, newestGameAt }
//                                                   -> { added, cardCount, newestGameAt }
//      add new games' cards to a deck; the server merges, so a stale client can't drop cards
//
// Analysis happens entirely in the browser; this route only stores the cards
// it produced. Contract: app/contracts/maiaDrills.ts. See docs/maia-drills.md.

import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import {
  addToDeck as addToDeckEndpoint,
  favoriteDeck,
  readDecks,
  saveDeck as saveDeckEndpoint,
} from '~/contracts/maiaDrills';
import { methodNotAllowed, parseQuery, reply } from '~/utils/contract.server';
import {
  MAX_BODY_BYTES,
  addToDeck,
  completedCounts,
  isValidEditToken,
  isValidId,
  listFavorites,
  loadCompleted,
  loadDeck,
  saveDeck,
  setFavorite,
  validateAddition,
  validateDeck,
} from '~/utils/maiaDrills/decks.server';
import { checkRateLimit } from '~/utils/rateLimit.server';

type DeckEndpoint = typeof saveDeckEndpoint | typeof favoriteDeck | typeof addToDeckEndpoint | typeof readDecks;

function tooMany(endpoint: DeckEndpoint, retryAfter: number, message = 'Too many requests. Try again later.') {
  return reply(endpoint, 429, { error: message }, { 'Retry-After': String(retryAfter) });
}

async function readJsonBody(
  endpoint: typeof saveDeckEndpoint | typeof favoriteDeck | typeof addToDeckEndpoint,
  request: Request,
): Promise<{ body: unknown } | { error: Response }> {
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) {
    return { error: reply(endpoint, 413, { error: 'Deck is too large.' }) };
  }
  try {
    return { body: JSON.parse(raw) };
  } catch {
    return { error: reply(endpoint, 400, { error: 'Body must be valid JSON.' }) };
  }
}

export async function action({ request }: ActionFunctionArgs) {
  if (request.method === 'PUT') return handleFavorite(request);
  if (request.method === 'PATCH') return handleAdd(request);
  if (request.method !== 'POST') return methodNotAllowed();

  const limit = await checkRateLimit(request, 'maiaDrills', 'save', saveDeckEndpoint.rateLimits[0]);
  if (!limit.allowed) {
    return tooMany(saveDeckEndpoint, limit.retryAfter, 'Too many decks saved from this address. Try again later.');
  }

  const parsed = await readJsonBody(saveDeckEndpoint, request);
  if ('error' in parsed) return parsed.error;

  const validated = validateDeck(parsed.body);
  if (!validated.ok) return reply(saveDeckEndpoint, 400, { error: validated.error });

  try {
    const { id, editToken } = await saveDeck(validated.value);
    return reply(saveDeckEndpoint, 201, { id, editToken });
  } catch (error) {
    console.error('maiaDrills: failed to save deck', error);
    return reply(saveDeckEndpoint, 503, { error: 'Could not save the deck right now.' });
  }
}

async function handleAdd(request: Request) {
  // Same budget as saving: each add is a full analysis run's worth of cards.
  const limit = await checkRateLimit(request, 'maiaDrills', 'add', addToDeckEndpoint.rateLimits[0]);
  if (!limit.allowed) return tooMany(addToDeckEndpoint, limit.retryAfter);

  const parsed = await readJsonBody(addToDeckEndpoint, request);
  if ('error' in parsed) return parsed.error;

  const { id, editToken } = (parsed.body ?? {}) as Record<string, unknown>;
  if (typeof id !== 'string' || !isValidId(id)) {
    return reply(addToDeckEndpoint, 400, { error: 'Missing or malformed id.' });
  }
  const validated = validateAddition(parsed.body);
  if (!validated.ok) return reply(addToDeckEndpoint, 400, { error: validated.error });

  try {
    // No token is fine for a favorite: anyone can add newer games to one.
    const token = typeof editToken === 'string' && isValidEditToken(editToken) ? editToken : null;
    const result = await addToDeck(id, token, validated.value);
    if (result.outcome === 'not-found') {
      return reply(addToDeckEndpoint, 404, { error: 'That deck has expired or never existed.' });
    }
    if (result.outcome === 'forbidden') {
      return reply(addToDeckEndpoint, 403, {
        error: 'Only the browser that built this deck can add to it until it’s a favorite.',
      });
    }
    const { added, cardCount, newestGameAt } = result;
    return reply(addToDeckEndpoint, 200, { added, cardCount, newestGameAt });
  } catch (error) {
    console.error('maiaDrills: failed to add to deck', error);
    return reply(addToDeckEndpoint, 503, { error: 'Could not update the deck right now.' });
  }
}

async function handleFavorite(request: Request) {
  const limit = await checkRateLimit(request, 'maiaDrills', 'favorite', favoriteDeck.rateLimits[0]);
  if (!limit.allowed) return tooMany(favoriteDeck, limit.retryAfter);

  const parsed = await readJsonBody(favoriteDeck, request);
  if ('error' in parsed) return parsed.error;

  const { id, editToken, favorite } = (parsed.body ?? {}) as Record<string, unknown>;
  if (typeof id !== 'string' || !isValidId(id)) {
    return reply(favoriteDeck, 400, { error: 'Missing or malformed id.' });
  }
  if (typeof favorite !== 'boolean') {
    return reply(favoriteDeck, 400, { error: '"favorite" must be true or false.' });
  }
  if (typeof editToken !== 'string' || !isValidEditToken(editToken)) {
    return reply(favoriteDeck, 403, { error: 'Only the browser that built this deck can change it.' });
  }

  try {
    const outcome = await setFavorite(id, editToken, favorite);
    if (outcome === 'not-found') {
      return reply(favoriteDeck, 404, { error: 'That deck has expired or never existed.' });
    }
    if (outcome === 'forbidden') {
      return reply(favoriteDeck, 403, { error: 'Only the browser that built this deck can change it.' });
    }
    return reply(favoriteDeck, 200, { id, favorite });
  } catch (error) {
    console.error('maiaDrills: failed to update favorite', error);
    return reply(favoriteDeck, 503, { error: 'Could not update the deck right now.' });
  }
}

export async function loader({ request }: LoaderFunctionArgs) {
  const query = parseQuery(readDecks.query, request);
  if (!query.ok) return reply(readDecks, 400, { error: query.error });
  const { id } = query.data;

  const limit = await checkRateLimit(request, 'maiaDrills', 'read', readDecks.rateLimits[0]);
  if (!limit.allowed) return tooMany(readDecks, limit.retryAfter);

  try {
    if (id) {
      const [deck, completed] = await Promise.all([loadDeck(id), loadCompleted(id)]);
      if (!deck) return reply(readDecks, 404, { error: 'That deck has expired or never existed.' });
      // Favoriting rewrites the deck, so a cached copy would show a stale star.
      return reply(readDecks, 200, { deck, completed: completed ?? [] }, { 'Cache-Control': 'no-store' });
    }
    // Uncached: someone who just favorited a deck expects to see it listed.
    const favorites = await listFavorites();
    const counts = await completedCounts(favorites.map((d) => d.id));
    // Clamped: ids of cards a deck has since dropped (past the card cap) still count in the hash.
    const decks = favorites.map((d, i) => ({ ...d, completed: Math.min(counts[i], d.cardCount) }));
    return reply(readDecks, 200, { decks }, { 'Cache-Control': 'no-store' });
  } catch (error) {
    console.error('maiaDrills: failed to read decks', error);
    return reply(readDecks, 503, { error: 'Could not load decks right now.' });
  }
}
