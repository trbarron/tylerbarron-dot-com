#!/usr/bin/env node
/**
 * The Pokémon Cup's entries, held in Redis (app/utils/pokemonCup/entries.server.ts).
 *
 *   npm run pokemon:queue                       list the entries
 *   npm run pokemon:queue -- pull [dir]         write them as a cup folder (default ./pokemon-cup)
 *   npm run pokemon:queue -- remove <bot name>  remove one entry
 *
 * Reads REDIS_URL or REDIS_TLS_URL (the npm script loads .env). A pulled folder
 * is ready for `npm run cup -- check <dir>` in the pokemon-cup-2k27 repository.
 * These are strangers' bots: run them only through that command, which uses containers.
 */

import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import Redis from 'ioredis';

const ENTRIES_KEY = 'pokemoncup:entries';
const BOTS_KEY = 'pokemoncup:bots';
// The same safety check the site enforces; filenames are sanitized separately.
const UNSAFE_NAME = /[/\\]|[\p{Cc}\p{Cf}]/u;

function isSafeName(name) {
  return (
    typeof name === 'string' &&
    name.length >= 1 &&
    name.length <= 40 &&
    name !== '.' &&
    name !== '..' &&
    !UNSAFE_NAME.test(name)
  );
}

function fileStem(name, used) {
  const base = /^[A-Za-z0-9_-]+$/.test(name)
    ? name
    : name.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'bot';
  let candidate = base;
  let n = 2;
  while (used.has(candidate.toLowerCase())) candidate = `${base}-${n++}`;
  used.add(candidate.toLowerCase());
  return candidate;
}

/**
 * The files of a cup folder. Throws if a stored bot doesn't match its hash.
 * @returns {Record<string, string | Buffer>} path → contents
 */
export function cupFiles(entries, bots, seed) {
  /** @type {Record<string, string | Buffer>} */
  const files = {};
  const usedStems = new Set();
  const sorted = Object.entries(entries)
    .map(([key, raw]) => [key, JSON.parse(raw)])
    .sort(([, a], [, b]) => a.submitted.localeCompare(b.submitted));
  const cupEntries = [];
  for (const [key, entry] of sorted) {
    if (!isSafeName(entry.botName) || key !== entry.botName.toLowerCase())
      throw new Error(`Refusing unsafe name in ${entry.id}`);
    if (!bots[key]) throw new Error(`${entry.botName} has no stored bot`);
    const source = gunzipSync(Buffer.from(bots[key], 'base64'), { maxOutputLength: 1024 * 1024 });
    if (createHash('sha256').update(source).digest('hex') !== entry.sha256)
      throw new Error(`${entry.botName} does not match its hash`);
    const stem = fileStem(entry.botName, usedStems);
    files[`bots/${stem}.py`] = source;
    files[`squads/${stem}.txt`] = `${entry.squad}\n`;
    cupEntries.push({
      name: entry.botName,
      author: entry.author,
      bot: `bots/${stem}.py`,
      squad: `squads/${stem}.txt`,
    });
  }
  const cup = {
    name: 'Pokémon Cup 2k27',
    seed,
    gamesPerPairing: 10,
    entries: cupEntries,
  };
  files['cup.json'] = `${JSON.stringify(cup, null, 2)}\n`;
  return files;
}

async function main() {
  const url = process.env.REDIS_URL || process.env.REDIS_TLS_URL;
  if (!url) throw new Error('Set REDIS_URL or REDIS_TLS_URL (in .env)');
  const [command = 'list', arg] = process.argv.slice(2);
  const redis = new Redis(url, {
    maxRetriesPerRequest: 2,
    ...(process.env.REDIS_TLS_REJECT_UNAUTHORIZED === '0' && { tls: { rejectUnauthorized: false } }),
  });
  try {
    const entries = await redis.hgetall(ENTRIES_KEY);
    if (command === 'list') {
      const all = Object.values(entries).map((raw) => JSON.parse(raw));
      if (all.length === 0) console.log('No entries.');
      for (const e of all.sort((a, b) => a.submitted.localeCompare(b.submitted)))
        console.log(`${e.submitted}  ${e.botName} by ${e.author}  v${e.version}  ${(e.size / 1024).toFixed(1)} KB`);
    } else if (command === 'pull') {
      const dir = path.resolve(arg ?? 'pokemon-cup');
      if (fs.existsSync(path.join(dir, 'results.jsonl')))
        throw new Error(`${dir} already has results. Use a new folder.`);
      const old = path.join(dir, 'cup.json');
      const seed = fs.existsSync(old) ? JSON.parse(fs.readFileSync(old, 'utf8')).seed : randomBytes(16).toString('hex');
      const files = cupFiles(entries, await redis.hgetall(BOTS_KEY), seed);
      for (const [name, contents] of Object.entries(files)) {
        const file = path.join(dir, name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, contents);
      }
      console.log(`${Object.keys(entries).length} entries written to ${dir}. Next, in the cup repository:`);
      console.log(`  npm run cup -- check ${dir}`);
      console.log('To allow model calls, add "models": { "maxSpendUsd": <limit> } to cup.json.');
    } else if (command === 'remove') {
      const key = (arg ?? '').toLowerCase();
      if (!entries[key]) throw new Error(`No entry called ${arg ?? '(none given)'}`);
      await redis.multi().hdel(ENTRIES_KEY, key).hdel(BOTS_KEY, key).exec();
      console.log(`Removed ${arg}.`);
    } else {
      throw new Error(`Unknown command "${command}". Use list, pull [dir] or remove <bot name>.`);
    }
  } finally {
    redis.disconnect();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
