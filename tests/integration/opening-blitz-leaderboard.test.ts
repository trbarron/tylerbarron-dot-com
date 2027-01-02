import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeRedis, getRedisClient } from '~/utils/redis.server';
import {
  KEYS,
  claimUsername,
  recordRun,
  standings,
  usernameFor,
} from '~/features/opening-blitz/server/leaderboard.server';

const url = process.env.TEST_REDIS_URL;
const isLocal = Boolean(url && /^redis:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/\d+)?$/.test(url));
if (url && !isLocal) throw new Error('TEST_REDIS_URL must point to local Redis');

describe.skipIf(!isLocal)('Opening Blitz leaderboard (real Redis)', () => {
  const name = `t_${randomUUID().slice(0, 8)}`;
  const run = (score: number) => ({ score, correct: score, attempts: score + 1 });
  let before: { total: number; runs: number };

  beforeAll(async () => {
    process.env.REDIS_URL = url;
    const s = await standings(getRedisClient(), null);
    before = { total: s.total, runs: s.runs };
  });

  afterAll(async () => {
    const redis = getRedisClient();
    await redis.zrem(KEYS.totals, name);
    await redis.del(KEYS.name(name));
    await redis.decrby(KEYS.total, 15);
    await redis.decrby(KEYS.runs, 3);
    await closeRedis();
    delete process.env.REDIS_URL;
  });

  it('counts anonymous runs in the total, and credits one to the name chosen next', async () => {
    const redis = getRedisClient();
    const first = { ...run(4), runId: randomUUID() };
    const [anonymous, retry] = await Promise.all([recordRun(redis, null, first), recordRun(redis, null, first)]);
    expect(retry).toEqual(anonymous);
    expect(anonymous.unclaimed).toMatch(/^[A-Za-z0-9_-]{16}$/);

    const claimed = await claimUsername(redis, name, anonymous.unclaimed);
    expect(claimed?.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(await usernameFor(redis, claimed!.token)).toBe(name);
    // Each unclaimed run credits once.
    expect(await redis.exists(KEYS.unclaimed(anonymous.unclaimed!))).toBe(0);

    expect(await recordRun(redis, null, first)).toEqual(anonymous);
    expect(await redis.exists(KEYS.unclaimed(anonymous.unclaimed!))).toBe(0);
    const second = { ...run(6), runId: randomUUID() };
    expect(await recordRun(redis, name, second)).toEqual({});
    expect(await recordRun(redis, name, second)).toEqual({});
    expect(await recordRun(redis, name, run(5))).toEqual({});

    const s = await standings(redis, name);
    expect(s.total - before.total).toBe(15);
    expect(s.runs - before.runs).toBe(3);
    expect(s.you).toMatchObject({ username: name, total: 15 });
    expect(s.top.find((r) => r.username === name)?.total ?? 15).toBe(15);
  });

  it('lets another browser use the same name, whatever the case', async () => {
    const redis = getRedisClient();
    const before = (await standings(redis, name)).you!.total;
    const anonymous = await recordRun(redis, null, run(4));
    const other = await claimUsername(redis, name.toUpperCase(), anonymous.unclaimed);
    // The first spelling stays, with a token of its own.
    expect(other.username).toBe(name);
    expect(await usernameFor(redis, other.token)).toBe(name);
    await recordRun(redis, name, run(2));
    expect((await standings(redis, name)).you!.total).toBe(before + 6);
  });
});
