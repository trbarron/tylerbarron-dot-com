#!/usr/bin/env node
/**
 * Run a command with TEST_REDIS_URL set to a throwaway Redis, so the tests that
 * need one run instead of skipping.
 *
 *   npm run test:redis                                   (the whole suite)
 *   npm run test:redis -- tests/integration              (some of it)
 *   npm run test:mutations:fast                          (the mutations, too)
 */

import { spawn } from 'node:child_process';
import { startScratchRedis, stopScratchRedis } from './lib/scratch-redis.mjs';

const command = process.argv.slice(2);
let redis = null;
const cleanup = () => {
  stopScratchRedis(redis);
  redis = null;
};
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    cleanup();
    process.exit(1);
  });

let code = 1;
try {
  // CI brings its own.
  if (!process.env.TEST_REDIS_URL)
    redis = await startScratchRedis({ onSpawn: (child) => (redis = { process: child }) });
  const env = { ...process.env, TEST_REDIS_URL: process.env.TEST_REDIS_URL ?? redis.url };
  const child = spawn(command[0], command.slice(1), { stdio: 'inherit', env });
  code = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (status) => resolve(status ?? 1));
  });
} catch (error) {
  console.error(error.message);
} finally {
  cleanup();
}
process.exit(code);
