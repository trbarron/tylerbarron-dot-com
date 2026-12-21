// A throwaway Redis for journeys that write (scores, games, votes), so a
// verification run never touches the production database. In-memory only:
// nothing is saved to disk, and stopping it discards everything.

import { spawn, spawnSync } from 'node:child_process';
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

/** How to run redis-server on `port`: the one installed here, or else Docker's. Null when there is neither. */
export function redisCommand(port) {
  const works = (cmd, args) => spawnSync(cmd, args, { stdio: 'ignore' }).status === 0;
  const options = ['--save', '', '--appendonly', 'no'];
  if (works('redis-server', ['--version']))
    return ['redis-server', '--port', String(port), '--bind', '127.0.0.1', ...options];
  if (works('docker', ['info']))
    return ['docker', 'run', '--rm', '-p', `127.0.0.1:${port}:6379`, 'redis:7-alpine', 'redis-server', ...options];
  return null;
}

/** Start redis-server on a free port. Returns { url, client, process }. */
export async function startScratchRedis({ onSpawn = () => {} } = {}) {
  const port = await freePort();
  const command = redisCommand(port);
  if (!command) throw new Error('needs redis-server (brew or apt install redis) or a running Docker');
  const child = spawn(command[0], command.slice(1), { stdio: 'ignore' });
  onSpawn(child);
  const spawned = await new Promise((resolve) => {
    child.once('error', resolve);
    child.once('spawn', () => resolve(null));
  });
  if (spawned) throw new Error(`could not start redis-server (${spawned.message})`);
  const url = `redis://127.0.0.1:${port}`;
  const client = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1 });
  // Connection errors while redis-server starts up are expected; the loop below retries.
  client.on('error', () => {});
  const deadline = Date.now() + 30_000; // Docker may have to pull the image first.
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
