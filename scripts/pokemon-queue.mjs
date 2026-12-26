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
// The same shape the site enforces; a name that doesn't match never becomes a path.
const NAME = /^[A-Za-z][A-Za-z0-9_-]{2,23}$/;

/**
 * The files of a cup folder. Throws if a stored bot doesn't match its hash.
 * @returns {Record<string, string | Buffer>} path → contents
 */
export function cupFiles(entries, bots, seed) {
  /** @type {Record<string, string | Buffer>} */
  const files = {};
  const sorted = Object.entries(entries)
    .map(([key, raw]) => [key, JSON.parse(raw)])
    .sort(([, a], [, b]) => a.submitted.localeCompare(b.submitted));
  for (const [key, entry] of sorted) {
    if (!NAME.test(entry.botName) || key !== entry.botName.toLowerCase())
      throw new Error(`Refusing unsafe name in ${entry.id}`);
    if (!bots[key]) throw new Error(`${entry.botName} has no stored bot`);
    const source = gunzipSync(Buffer.from(bots[key], 'base64'), { maxOutputLength: 1024 * 1024 });
    if (createHash('sha256').update(source).digest('hex') !== entry.sha256)
      throw new Error(`${entry.botName} does not match its hash`);
    files[`bots/${entry.botName}.py`] = source;
    files[`squads/${entry.botName}.txt`] = `${entry.squad}\n`;
  }
  const cup = {
    name: 'Pokémon Cup 2k27',
    seed,
    gamesPerPairing: 10,
    entries: sorted.map(([, e]) => ({
      name: e.botName,
      author: e.author,
      bot: `bots/${e.botName}.py`,
      squad: `squads/${e.botName}.txt`,
    })),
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
