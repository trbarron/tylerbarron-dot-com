/** Pokémon Cup storage against a real Redis: names, replacement codes, limits, and what the queue script reads back. */

import { randomBytes } from 'node:crypto';
import Redis from 'ioredis';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const url = process.env.TEST_REDIS_URL;
if (url && !/^redis:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/\d+)?$/.test(url))
  throw new Error('TEST_REDIS_URL must point to local Redis');
const redis = url ? new Redis(url) : (null as unknown as Redis);
vi.mock('~/utils/redis.server', () => ({ getRedisClient: () => redis }));

import { BOTS_KEY, ENTRIES_KEY, MAX_ENTRIES, fetchEntries, saveEntry } from '~/utils/pokemonCup/entries.server';
import { cupFiles } from '../../scripts/pokemon-queue.mjs';

const entry = { botName: 'MyBot', author: 'Zoë', source: 'print("é")\n', squad: 'Raichu\n- Toxic', code: '' };

describe.skipIf(!url)('Pokémon Cup entries', () => {
  beforeEach(async () => void (await redis.del(ENTRIES_KEY, BOTS_KEY)));
  afterAll(async () => {
    await redis.del(ENTRIES_KEY, BOTS_KEY);
    redis.disconnect();
  });

  it('gives a name to one of several people who ask at once', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => saveEntry(entry)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.reason === 'taken')).toHaveLength(7);
  });

  it('replaces an entry only with its code, ignoring case in the name', async () => {
    const first = await saveEntry(entry);
    if (!first.ok) throw new Error(first.reason);
    expect(await saveEntry({ ...entry, botName: 'MYBOT' })).toEqual({ ok: false, reason: 'taken' });
    expect(await saveEntry({ ...entry, code: 'b'.repeat(32) })).toEqual({ ok: false, reason: 'wrong-code' });
    expect(await saveEntry({ ...entry, botName: 'Other', code: first.code })).toEqual({
      ok: false,
      reason: 'wrong-code',
    });
    const second = await saveEntry({ ...entry, source: 'new', code: first.code });
    expect(second).toMatchObject({ ok: true, code: first.code, entry: { version: 2 } });
    const third = await saveEntry({ ...entry, source: 'newer', code: first.code });
    expect(third).toMatchObject({ ok: true, entry: { version: 3 } });
    expect(await redis.hlen(ENTRIES_KEY)).toBe(1);
  });

  it('stops at the entry limit but still allows replacements', async () => {
    const made = [];
    for (let i = 0; i < MAX_ENTRIES; i++) made.push(await saveEntry({ ...entry, botName: `Bot${i}` }));
    expect(await saveEntry({ ...entry, botName: 'OneMore' })).toEqual({ ok: false, reason: 'full' });
    const first = made[0];
    expect(first.ok && (await saveEntry({ ...entry, botName: 'Bot0', code: first.code })).ok).toBe(true);
  });

  it('stops at the storage limit', async () => {
    const big = () => randomBytes(380 * 1024).toString('base64'); // barely compresses
    let stored = 0;
    while ((await saveEntry({ ...entry, botName: `Big${stored}`, source: big() })).ok) stored++;
    expect(stored).toBeGreaterThan(10);
    expect(stored).toBeLessThan(MAX_ENTRIES);
    expect(await redis.hlen(BOTS_KEY)).toBe(stored);
  });

  it('shows the page only names and dates', async () => {
    await saveEntry(entry);
    expect(await fetchEntries()).toEqual([{ botName: 'MyBot', author: 'Zoë', submitted: expect.any(String) }]);
  });

  it('writes a cup folder, and refuses a bot that does not match its hash', async () => {
    await saveEntry(entry);
    const files = cupFiles(await redis.hgetall(ENTRIES_KEY), await redis.hgetall(BOTS_KEY), 's');
    expect(String(files['bots/MyBot.py'])).toBe(entry.source);
    expect(JSON.parse(String(files['cup.json'])).entries).toEqual([
      { name: 'MyBot', author: 'Zoë', bot: 'bots/MyBot.py', squad: 'squads/MyBot.txt' },
    ]);
    const other = await saveEntry({ ...entry, botName: 'Other', source: 'x' });
    expect(other.ok).toBe(true);
    const bots = await redis.hgetall(BOTS_KEY);
    expect(() => cupFiles({ mybot: 'x' }, {}, 's')).toThrow();
    const entries = await redis.hgetall(ENTRIES_KEY);
    expect(() => cupFiles(entries, { ...bots, mybot: bots.other }, 's')).toThrow(/does not match its hash/);
  });
});
