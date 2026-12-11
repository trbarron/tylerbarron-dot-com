// Opening Blitz's shared leaderboard: every run's points add to one total for
// all players, and named players also add to their own. A username is claimed
// once, case-insensitively, and comes with a secret token the browser keeps;
// there is no rename. Runs are scored in the browser (repertoires never leave
// it), so the server can only check that a run's numbers are possible.

import { createHash, randomBytes } from 'node:crypto';
import type Redis from 'ioredis';
import { maxScore } from './scoring';
import type { Standing, Standings } from './types';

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
}

/** A run's numbers, if a real run could have them. */
export function parseRun(body: unknown): RunPost | null {
  if (typeof body !== 'object' || body === null) return null;
  const { score, correct, attempts } = body as Record<string, unknown>;
  if (!count(score) || !count(correct) || !count(attempts)) return null;
  if (attempts < 1 || attempts > MAX_ATTEMPTS || correct > attempts) return null;
  if (score > maxScore(correct)) return null;
  return { score, correct, attempts };
}

export async function usernameFor(redis: Redis, token: string): Promise<string | null> {
  return redis.get(KEYS.token(token));
}

/**
 * Claim a username; null if someone has it. `unclaimed` credits a run posted
 * from this browser before it had a name.
 */
export async function claimUsername(
  redis: Redis,
  username: string,
  unclaimed?: unknown,
): Promise<{ token: string } | null> {
  if (!(await redis.set(KEYS.name(username), username, 'NX'))) return null;
  const token = randomBytes(24).toString('base64url');
  await redis.set(KEYS.token(token), username);
  if (validId(unclaimed)) {
    const points = Number(await redis.getdel(KEYS.unclaimed(unclaimed)));
    if (points > 0) await redis.zincrby(KEYS.totals, points, username);
  }
  return { token };
}

/** Add a run to the totals. Without a username, returns an id to credit it by later. */
export async function recordRun(redis: Redis, username: string | null, run: RunPost): Promise<{ unclaimed?: string }> {
  const tx = redis.multi().incrby(KEYS.total, run.score).incr(KEYS.runs);
  if (username && run.score > 0) tx.zincrby(KEYS.totals, run.score, username);
  let unclaimed: string | undefined;
  if (!username && run.score > 0) {
    unclaimed = randomBytes(12).toString('base64url');
    tx.set(KEYS.unclaimed(unclaimed), run.score, 'EX', UNCLAIMED_TTL_SECONDS);
  }
  await tx.exec();
  return unclaimed ? { unclaimed } : {};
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
