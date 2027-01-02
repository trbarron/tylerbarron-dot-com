import Redis from 'ioredis';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { restoreSnapshot, takeSnapshot } from '../../infra/redis-backup/snapshot.mjs';

const url = process.env.TEST_REDIS_URL;
const isLocal = Boolean(url && /^redis:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/\d+)?$/.test(url));
if (url && !isLocal) throw new Error('TEST_REDIS_URL must point to local Redis');

describe.skipIf(!isLocal)('Redis backup (real Redis)', () => {
  // Databases of its own: a snapshot covers everything, and other suites share this server.
  const from = new Redis(url!, { db: 9, lazyConnect: true });
  const to = new Redis(url!, { db: 10, lazyConnect: true });
  const binary = Buffer.from([0x1f, 0x8b, 0x00, 0xff, 0xfe]);
  const inAnHour = Date.now() + 3_600_000;

  beforeEach(async () => {
    await from.flushdb();
    await to.flushdb();
  });
  afterAll(async () => {
    await from.flushdb();
    await to.flushdb();
    from.disconnect();
    to.disconnect();
  });

  /** Every key's contents, read without the code under test. */
  const contents = async (redis: Redis) => {
    const read: Record<string, (key: string) => Promise<unknown>> = {
      string: (key) => redis.getBuffer(key),
      hash: (key) => redis.hgetallBuffer(key),
      list: (key) => redis.lrange(key, 0, -1),
      set: async (key) => (await redis.smembers(key)).sort(),
      zset: (key) => redis.zrange(key, 0, -1, 'WITHSCORES'),
    };
    const keys = (await redis.keys('*')).sort();
    return Promise.all(keys.map(async (key) => [key, await read[await redis.type(key)](key)]));
  };
  // What a backup file holds.
  const saved = async () => JSON.parse(JSON.stringify(await takeSnapshot(from)));

  it('restores every type exactly, with its expiry', async () => {
    await from.set('text', 'Ta’ Ħaġrat ♟');
    await from.set('empty', '');
    await from.set('binary', binary);
    await from.set('expiring', 'x', 'PXAT', inAnHour);
    await from.hset('hash', { a: '1', 'b:c': '{"x":1}' });
    await from.hset('hash', 'packed', binary);
    // Enough to need several writes.
    await from.hset('big', Object.fromEntries(Array.from({ length: 2500 }, (_, i) => [`f${i}`, `v${i}`])));
    await from.rpush('list', 'b', 'a', 'b');
    await from.sadd('set', 'one', 'two');
    await from.zadd('zset', 1.1, 'one', -3, 'two', 1e21, '3', 'inf', 'top');

    const backup = await saved();
    expect(backup.count).toBe(9);
    const result = await restoreSnapshot(to, backup);

    expect(result.written).toHaveLength(9);
    expect(await contents(to)).toEqual(await contents(from));
    expect(await to.pexpiretime('expiring')).toBe(inAnHour);
    expect(await to.pexpiretime('text')).toBe(-1);
  });

  it('covers a database larger than one scan', async () => {
    await from.mset(Object.fromEntries(Array.from({ length: 1500 }, (_, i) => [`key:${i}`, `${i}`])));
    const backup = await saved();
    expect(backup.count).toBe(1500);
    await restoreSnapshot(to, backup);
    expect(await contents(to)).toEqual(await contents(from));
  });

  it('leaves out rate limits, which hold IP addresses', async () => {
    await from.set('ratelimit:maia:save:203.0.113.7:1', '3');
    await from.set('kept', '1');
    expect(Object.keys((await saved()).entries)).toEqual(['kept']);
  });

  it('fails rather than skip a type it can’t copy', async () => {
    await from.xadd('stream', '*', 'a', '1');
    await expect(takeSnapshot(from)).rejects.toThrow('stream');
  });

  it('keeps existing keys unless told to replace them, and drops expired ones', async () => {
    await from.rpush('list', 'old');
    await from.set('other', 'old');
    await from.set('gone', 'x', 'PXAT', inAnHour);
    const backup = await saved();
    backup.entries.gone.expiresAt = Date.now() - 1;
    await to.rpush('list', 'new');

    expect(await restoreSnapshot(to, backup, { dryRun: true })).toEqual({
      written: ['other'],
      existing: ['list'],
      expired: ['gone'],
    });
    expect(await to.keys('*')).toEqual(['list']);

    await restoreSnapshot(to, backup);
    expect(await to.lrange('list', 0, -1)).toEqual(['new']);
    expect(await to.get('other')).toBe('old');

    await restoreSnapshot(to, backup, { only: 'li', replace: true });
    expect(await to.lrange('list', 0, -1)).toEqual(['old']);
    expect(await to.exists('gone')).toBe(0);
  });
});
