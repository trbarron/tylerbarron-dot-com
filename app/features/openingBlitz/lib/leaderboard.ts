import { parseJson, writeStorage } from '~/utils/browserStorage';
import { saveUsername } from '~/hooks/useUsername';
import type { Player, RunResult, Standings } from './types';

export const PLAYER_KEY = 'openingBlitz:player';

export function parsePlayer(raw: string | null): Player | null {
  const v = parseJson(raw) as Partial<Player> | null;
  return typeof v?.username === 'string' && typeof v.token === 'string'
    ? { username: v.username, token: v.token }
    : null;
}

const savePlayer = (player: Player | null) => writeStorage(PLAYER_KEY, player && JSON.stringify(player));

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
  saveUsername(player.username);
  return player;
}
