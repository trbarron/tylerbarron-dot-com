/**
 * Copies every Redis key to a JSON-safe object and back. Readable JSON, not
 * DUMP payloads: those only load into the same or a newer Redis, and not into
 * the other vendors' servers.
 */

// How to read each type, and the command that writes the same flat list back.
const TYPES = {
  string: { read: (key) => ['GET', key], write: 'SET' },
  hash: { read: (key) => ['HGETALL', key], write: 'HSET' },
  list: { read: (key) => ['LRANGE', key, 0, -1], write: 'RPUSH' },
  set: { read: (key) => ['SMEMBERS', key], write: 'SADD' },
  zset: { read: (key) => ['ZRANGE', key, 0, -1, 'WITHSCORES'], write: 'ZADD' },
};

// Named after visitors' IP addresses, and worthless an hour later.
const SKIP = /^ratelimit:/;
const BATCH = 200;

const encode = (bytes) => {
  const text = bytes.toString('utf8');
  return Buffer.from(text, 'utf8').equals(bytes) ? text : { base64: bytes.toString('base64') };
};
const decode = (value) => (typeof value === 'string' ? value : Buffer.from(value.base64, 'base64'));

const run = (redis, commands) => Promise.all(commands.map(([name, ...args]) => redis.callBuffer(name, ...args)));

/** `{ takenAt, count, entries: { key: { type, expiresAt?, value } } }`, `value` as Redis lists it. */
export async function takeSnapshot(redis) {
  const entries = {};
  for await (const batch of redis.scanStream({ count: BATCH })) {
    const keys = [...new Set(batch)].filter((key) => !SKIP.test(key));
    const types = (
      await run(
        redis,
        keys.map((key) => ['TYPE', key]),
      )
    ).map(String);
    const known = keys.map((key, i) => ({ key, type: types[i] })).filter(({ type }) => type !== 'none');
    for (const { key, type } of known) if (!TYPES[type]) throw new Error(`Can't back up ${key}: it is a ${type}`);

    const values = await run(
      redis,
      known.map(({ key, type }) => TYPES[type].read(key)),
    );
    const expiries = await run(
      redis,
      known.map(({ key }) => ['PEXPIRETIME', key]),
    );
    known.forEach(({ key, type }, i) => {
      const value = [values[i]].flat();
      // Gone between the calls: expired or deleted.
      if (Number(expiries[i]) === -2 || value.length === 0 || value[0] === null) return;
      entries[key] = {
        type,
        ...(Number(expiries[i]) > 0 && { expiresAt: Number(expiries[i]) }),
        value: value.map(encode),
      };
    });
  }
  return { takenAt: new Date().toISOString(), count: Object.keys(entries).length, entries };
}

/**
 * Writes a snapshot's keys. A key that already exists is left alone unless
 * `replace` is set. Returns the keys it wrote (or would, with `dryRun`).
 */
export async function restoreSnapshot(redis, { entries }, { only = '', replace = false, dryRun = false } = {}) {
  const result = { written: [], existing: [], expired: [] };
  for (const [key, { type, expiresAt, value }] of Object.entries(entries)) {
    if (!key.startsWith(only)) continue;
    if (!TYPES[type]) throw new Error(`Can't restore ${key}: unknown type ${type}`);
    if (expiresAt && expiresAt <= Date.now()) {
      result.expired.push(key);
      continue;
    }
    if (!replace && (await redis.exists(key))) {
      result.existing.push(key);
      continue;
    }
    result.written.push(key);
    if (dryRun) continue;

    const items = value.map(decode);
    // ZADD takes score then member; Redis lists them the other way round.
    if (type === 'zset') for (let i = 0; i < items.length; i += 2) [items[i], items[i + 1]] = [items[i + 1], items[i]];
    const write = redis.multi().del(key);
    // Whole pairs per command, and few enough for one call.
    for (let i = 0; i < items.length; i += 1000) write.call(TYPES[type].write, key, ...items.slice(i, i + 1000));
    if (expiresAt) write.pexpireat(key, expiresAt);
    for (const [error] of await write.exec()) if (error) throw error;
  }
  return result;
}
