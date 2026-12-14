// Opening Blitz's shared leaderboard: every run's points add to one total for
// all players, and named players also add to their own. Usernames are
// case-insensitive; each browser that enters one gets its own secret token for
// it, so one name can be used on several devices. There is no rename. Runs are scored in the browser (repertoires never leave
// it), so the server can only check that a run's numbers are possible.

import { createHash, randomBytes } from 'node:crypto';
import type Redis from 'ioredis';
import { maxScore } from '../lib/scoring';
import type { Standing, Standings } from '../lib/types';

export const KEYS = {
  total: 'openingBlitz:total',
  runs: 'openingBlitz:runs',
  /** ZSET username → points. */
  totals: 'openingBlitz:totals',
  name: (username: string) => `openingBlitz:name:${username.toLowerCase()}`,
  token: (token: string) => `openingBlitz:token:${createHash('sha256').update(token).digest('hex')}`,
  unclaimed: (id: string) => `openingBlitz:unclaimed:${id}`,
};

/** How long a run posted before choosing a username can still be credited to it. */
export const UNCLAIMED_TTL_SECONDS = 60 * 60;
/** More answers than any run can give at 5 s a move inside an hour-long session. */
export const MAX_ATTEMPTS = 5000;
export const LEADERBOARD_SIZE = 20;

export function validUsername(u: unknown): u is string {
  return typeof u === 'string' && /^[A-Za-z0-9_]{2,20}$/.test(u);
}

export const validToken = (t: unknown): t is string => typeof t === 'string' && /^[A-Za-z0-9_-]{32}$/.test(t);
const validId = (t: unknown): t is string => typeof t === 'string' && /^[A-Za-z0-9_-]{16}$/.test(t);
const count = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;

export interface RunPost {
  score: number;
  correct: number;
  attempts: number;
  runId?: string;
}

/** A run's numbers, if a real run could have them. */
export function parseRun(body: unknown): RunPost | null {
  if (typeof body !== 'object' || body === null) return null;
  const { score, correct, attempts, runId } = body as Record<string, unknown>;
  if (!count(score) || !count(correct) || !count(attempts)) return null;
  if (attempts < 1 || attempts > MAX_ATTEMPTS || correct > attempts) return null;
  if (score > maxScore(correct)) return null;
  // Older tabs post without an id.
  if (runId !== undefined && (typeof runId !== 'string' || !/^[A-Za-z0-9_-]{12,64}$/.test(runId))) return null;
  return { score, correct, attempts, runId };
}

export async function usernameFor(redis: Redis, token: string): Promise<string | null> {
  return redis.get(KEYS.token(token));
}

/**
 * Use a username in this browser, claiming it if it's new. A name already in
 * use keeps its first spelling. `unclaimed` credits a run posted from this
 * browser before it had a name.
 */
export async function claimUsername(
  redis: Redis,
  requested: string,
  unclaimed?: unknown,
): Promise<{ username: string; token: string }> {
  const username = (await redis.set(KEYS.name(requested), requested, 'NX'))
    ? requested
    : ((await redis.get(KEYS.name(requested))) ?? requested);
  const token = randomBytes(24).toString('base64url');
  await redis.set(KEYS.token(token), username);
  if (validId(unclaimed)) {
    const points = Number(await redis.getdel(KEYS.unclaimed(unclaimed)));
    if (points > 0) await redis.zincrby(KEYS.totals, points, username);
  }
  return { username, token };
}

// The receipt and increments must commit together. A retry after a lost
// response returns the original claim id, even for concurrent requests.
const RECORD_RUN = `
local receipt = redis.call('GET', KEYS[1])
if receipt then return receipt end
redis.call('INCRBY', KEYS[2], ARGV[1])
redis.call('INCR', KEYS[3])
if tonumber(ARGV[1]) > 0 then
  if ARGV[2] ~= '' then
    redis.call('ZINCRBY', KEYS[4], ARGV[1], ARGV[2])
  else
    redis.call('SET', KEYS[5], ARGV[1], 'EX', ARGV[4])
  end
end
redis.call('SET', KEYS[1], ARGV[3], 'EX', ARGV[4])
return ARGV[3]
`;

export async function recordRun(redis: Redis, username: string | null, run: RunPost): Promise<{ unclaimed?: string }> {
  const id = run.runId ?? randomBytes(16).toString('base64url');
  const claim = !username && run.score > 0 ? randomBytes(12).toString('base64url') : '';
  const receipt = await redis.eval(
    RECORD_RUN,
    5,
    `openingBlitz:receipt:${username ?? ''}:${id}`,
    KEYS.total,
    KEYS.runs,
    KEYS.totals,
    KEYS.unclaimed(claim),
    run.score,
    username ?? '',
    claim,
    UNCLAIMED_TTL_SECONDS,
  );
  return typeof receipt === 'string' && receipt ? { unclaimed: receipt } : {};
}

export async function standings(redis: Redis, username: string | null): Promise<Standings> {
  const [total, runs, players, flat, rank, score] = await Promise.all([
    redis.get(KEYS.total),
    redis.get(KEYS.runs),
    redis.zcard(KEYS.totals),
    redis.zrevrange(KEYS.totals, 0, LEADERBOARD_SIZE - 1, 'WITHSCORES'),
    username ? redis.zrevrank(KEYS.totals, username) : null,
    username ? redis.zscore(KEYS.totals, username) : null,
  ]);
  const top: Standing[] = [];
  for (let i = 0; i < flat.length; i += 2) top.push({ rank: i / 2 + 1, username: flat[i], total: Number(flat[i + 1]) });
  return {
    total: Number(total) || 0,
    runs: Number(runs) || 0,
    players,
    top,
    you: username && rank !== null && score !== null ? { rank: rank + 1, username, total: Number(score) } : null,
  };
}
