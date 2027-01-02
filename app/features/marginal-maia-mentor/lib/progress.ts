// Drill progress, shared by every device: the server keeps each deck's
// completed card ids (api/marginal-maia-mentor/progress). A completion is sticky, so
// sessions on two devices can only add to each other's progress.
//
// Sends go through a local queue (loadPending/savePending): a completion made
// offline, or a send that fails, waits there and rides along with the next one.

import { request, RequestError } from '~/utils/request';
import { loadPending, savePending } from './local-storage';

const URL = '/api/marginal-maia-mentor/progress';

/**
 * Mark cards completed, along with anything still queued. Resolves to every
 * completed id on the server, or null when it couldn't be reached (the cards
 * stay queued for next time).
 */
export async function sendCompleted(deckId: string, cardIds: string[] = []): Promise<string[] | null> {
  const ids = [...new Set([...loadPending(deckId), ...cardIds])];
  if (ids.length === 0) return null;
  savePending(deckId, ids);
  try {
    const data = await request<{ completed: string[] }>(URL, { body: { deck: deckId, completed: ids } });
    // Only what this request carried: a completion queued meanwhile still needs sending.
    const sent = new Set(ids);
    savePending(
      deckId,
      loadPending(deckId).filter((id) => !sent.has(id)),
    );
    return data.completed;
  } catch (err) {
    // A deck that's gone, or ids it refuses, will never succeed: stop retrying.
    if (err instanceof RequestError && [400, 404, 409].includes(err.status)) savePending(deckId, []);
    return null;
  }
}

export function withPending(deckId: string, serverIds: Iterable<string>): Set<string> {
  return new Set([...serverIds, ...loadPending(deckId)]);
}

export async function fetchCompleted(deckId: string): Promise<string[] | null> {
  try {
    return (await request<{ completed: string[] }>(`${URL}?deck=${encodeURIComponent(deckId)}`)).completed;
  } catch {
    return null;
  }
}

/** Clear the deck's progress for everyone. True when the server did it. */
export async function resetCompleted(deckId: string): Promise<boolean> {
  savePending(deckId, []);
  try {
    await request(`${URL}?deck=${encodeURIComponent(deckId)}`, { method: 'DELETE' });
    return true;
  } catch {
    return false;
  }
}
