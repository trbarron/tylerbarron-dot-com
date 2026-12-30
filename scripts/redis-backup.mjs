#!/usr/bin/env node
/**
 * Save or restore a copy of Redis by hand. Production is backed up every night
 * without this (docs/deployment.md, Redis backups).
 *
 *   npm run redis:backup -- save [file]                      copy REDIS_URL to a file (default ~/redis-backups/)
 *   npm run redis:backup -- restore <file>                   list what a restore would write
 *   npm run redis:backup -- restore <file> --write           write the keys that are missing
 *     --only <prefix>   just the keys that start with this
 *     --replace         also overwrite keys that exist
 *
 * Reads REDIS_URL or REDIS_TLS_URL (the npm script loads .env); set REDIS_URL to use another
 * database. `restore` takes the nightly .json.gz files as they are.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import Redis from 'ioredis';
import { restoreSnapshot, takeSnapshot } from '../infra/redis-backup/snapshot.mjs';

export function readBackup(file) {
  const bytes = fs.readFileSync(file);
  const backup = JSON.parse(bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes);
  const found = Object.values(backup.entries ?? {});
  if (found.length === 0 || found.length !== backup.count || !found.every((entry) => Array.isArray(entry.value)))
    throw new Error(`${file} isn't a complete backup made by this script`);
  return backup;
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { only: { type: 'string' }, replace: { type: 'boolean' }, write: { type: 'boolean' } },
  });
  const [command, file] = positionals;
  if (command !== 'save' && !(command === 'restore' && file)) throw new Error('Use save [file] or restore <file>.');
  const backup = command === 'restore' ? readBackup(file) : null;

  const url = process.env.REDIS_URL || process.env.REDIS_TLS_URL;
  if (!url) throw new Error('Set REDIS_URL or REDIS_TLS_URL (in .env)');
  const redis = new Redis(url, { maxRetriesPerRequest: 2 });
  redis.on('error', (error) => console.error('Redis client error:', error.message));
  try {
    if (command === 'save') {
      const snapshot = await takeSnapshot(redis);
      const target =
        file ?? path.join(os.homedir(), 'redis-backups', `${snapshot.takenAt.replace(/[:.]/g, '-')}.json.gz`);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const json = JSON.stringify(snapshot);
      // Decks, names and private tokens: for this user only, and never over an earlier backup.
      fs.writeFileSync(target, target.endsWith('.gz') ? gzipSync(json) : json, { mode: 0o600, flag: 'wx' });
      console.log(`${snapshot.count} keys saved to ${target}`);
      return;
    }
    const { written, existing, expired } = await restoreSnapshot(redis, backup, {
      only: values.only,
      replace: values.replace,
      dryRun: !values.write,
    });
    const verb = values.write ? 'Wrote' : 'Would write';
    console.log(`Backup from ${backup.takenAt}, into ${new URL(url).host}`);
    for (const key of written) console.log(`  ${key}`);
    console.log(`${verb} ${written.length}. Left alone: ${existing.length} that exist, ${expired.length} expired.`);
    if (!values.write) console.log('Nothing changed. Add --write to restore.');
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
