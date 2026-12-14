// The browser's side of the shared leaderboard: this browser's username and
// token (localStorage), and the API calls. See leaderboard.server.ts.

import { storageChanged } from '~/hooks/useStoredValue';
import type { Player, RunResult, Standings } from './types';

export const PLAYER_KEY = 'openingBlitz:player';

export function parsePlayer(raw: string | null): Player | null {
  try {
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v.username === 'string' && typeof v.token === 'string'
      ? { username: v.username, token: v.token }
      : null;
  } catch {
    return null;
  }
}

function savePlayer(player: Player | null) {
  try {
    if (player) localStorage.setItem(PLAYER_KEY, JSON.stringify(player));
    else localStorage.removeItem(PLAYER_KEY);
  } catch {
    // Blocked storage: the name holds for this page only.
  }
  storageChanged();
}

async function json<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof body.error === 'string' ? body.error : `HTTP ${res.status}`);
  return body as T;
}

export async function fetchStandings(username: string | null, signal: AbortSignal): Promise<Standings> {
  const query = username ? `?${new URLSearchParams({ username })}` : '';
  return json(await fetch(`/api/openingBlitz/leaderboard${query}`, { signal }));
}

const post = (path: string, body: unknown, signal?: AbortSignal) =>
  fetch(path, { signal, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Post a finished timed run. Returns an id to credit it by if the browser has no username yet. */
export async function postRun(
  player: Player | null,
  result: Pick<RunResult, 'score' | 'correct' | 'attempts'>,
  runId: string,
): Promise<{ unclaimed?: string }> {
  const { score, correct, attempts } = result;
  const res = await post(
    '/api/openingBlitz/run',
    { score, correct, attempts, runId, token: player?.token },
    AbortSignal.timeout(15000),
  );
  // The server no longer knows this browser's token: forget it, so a username can be chosen again.
  if (res.status === 401 && player) {
    savePlayer(null);
    return postRun(null, result, runId);
  }
  return json(res);
}

/** Use a username in this browser (an existing one too), crediting the run posted just before (`unclaimed`). Throws with the reason. */
export async function claimUsername(username: string, unclaimed?: string): Promise<Player> {
  const player = await json<Player>(await post('/api/openingBlitz/player', { username, unclaimed }));
  savePlayer(player);
  return player;
}
