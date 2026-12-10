// A throwaway Redis for journeys that write (scores, games, votes), so a
// verification run never touches the production database. In-memory only:
// nothing is saved to disk, and stopping it discards everything.

import { spawn } from 'node:child_process';
import net from 'node:net';
import Redis from 'ioredis';

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

/** Start redis-server on a free port. Returns { url, client, process }. */
export async function startScratchRedis({ onSpawn = () => {} } = {}) {
  const port = await freePort();
  const child = spawn(
    'redis-server',
    ['--port', String(port), '--bind', '127.0.0.1', '--save', '', '--appendonly', 'no'],
    {
      stdio: 'ignore',
    },
  );
  onSpawn(child);
  const spawned = await new Promise((resolve) => {
    child.once('error', resolve);
    child.once('spawn', () => resolve(null));
  });
  if (spawned)
    throw new Error(`could not start redis-server (${spawned.message}); install it with: brew install redis`);
  const url = `redis://127.0.0.1:${port}`;
  const client = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1 });
  // Connection errors while redis-server starts up are expected; the loop below retries.
  client.on('error', () => {});
  const deadline = Date.now() + 10_000;
  for (;;) {
    try {
      await client.connect();
      await client.ping();
      break;
    } catch (error) {
      if (Date.now() > deadline) throw new Error(`redis-server did not answer on ${port}: ${error.message}`);
      client.disconnect();
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  return { url, client, process: child };
}

/** Stop a Redis from startScratchRedis. */
export function stopScratchRedis(redis) {
  if (!redis) return;
  redis.client?.disconnect();
  redis.process?.kill('SIGTERM');
}
