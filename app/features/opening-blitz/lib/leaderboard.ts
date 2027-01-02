import { parseJson, writeStorage } from '~/utils/browser-storage';
import { saveUsername } from '~/hooks/use-username';
import { request, RequestError } from '~/utils/request';
import type { Player, RunResult, Standings } from './types';

export const PLAYER_KEY = 'openingBlitz:player';

export function parsePlayer(raw: string | null): Player | null {
  const v = parseJson(raw) as Partial<Player> | null;
  return typeof v?.username === 'string' && typeof v.token === 'string'
    ? { username: v.username, token: v.token }
    : null;
}

const savePlayer = (player: Player | null) => writeStorage(PLAYER_KEY, player && JSON.stringify(player));

export async function fetchStandings(username: string | null, signal: AbortSignal): Promise<Standings> {
  const query = username ? `?${new URLSearchParams({ username })}` : '';
  return request(`/api/opening-blitz/leaderboard${query}`, { signal });
}

/** Post a finished timed run. Returns an id to credit it by if the browser has no username yet. */
export async function postRun(
  player: Player | null,
  result: Pick<RunResult, 'score' | 'correct' | 'attempts'>,
  runId: string,
): Promise<{ unclaimed?: string }> {
  const { score, correct, attempts } = result;
  try {
    return await request('/api/opening-blitz/run', {
      body: { score, correct, attempts, runId, token: player?.token },
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    if (!player || !(err instanceof RequestError) || err.status !== 401) throw err;
    // The server no longer knows this browser's token: forget it, so a username can be chosen again.
    savePlayer(null);
    return postRun(null, result, runId);
  }
}

/** Use a username in this browser (an existing one too), crediting the run posted just before (`unclaimed`). Throws with the reason. */
export async function claimUsername(username: string, unclaimed?: string): Promise<Player> {
  const player = await request<Player>('/api/opening-blitz/player', {
    body: { username, unclaimed },
    failed: 'Couldn’t save the username.',
  });
  savePlayer(player);
  saveUsername(player.username);
  return player;
}
