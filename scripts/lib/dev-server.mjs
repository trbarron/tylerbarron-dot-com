import { spawn } from 'node:child_process';
import { serverCommand } from './pr-screenshots.mjs';

export const answering = (url) =>
  fetch(url, { signal: AbortSignal.timeout(3000) }).then(
    (response) => response.ok,
    () => false,
  );

/**
 * Resolve once `origin` answers. Returns the spawned server, or null when an
 * existing server was reused (only with `reuse`; otherwise a busy port throws,
 * since it may be serving another checkout). `onSpawn` receives the process
 * before it is ready, so a caller's signal handler can stop it mid-startup.
 */
export async function startDevServer({
  root,
  origin,
  command,
  env = process.env,
  reuse = false,
  log = console.log,
  onSpawn = () => {},
}) {
  if (await answering(origin)) {
    if (!reuse)
      throw new Error(
        `${origin} is already in use. Verify it serves this checkout, then use --reuse-server, or choose an unused --local port.`,
      );
    log(`using the explicitly selected existing server at ${origin}`);
    return null;
  }
  const [cmd, ...args] = serverCommand(command, origin);
  log(`starting the dev server for ${origin} ...`);
  const deadline = Date.now() + 120_000;
  for (let attempt = 1; ; attempt++) {
    const server = spawn(cmd, args, { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    server.stdout.resume();
    let errors = '';
    server.stderr.on('data', (chunk) => {
      errors = (errors + chunk).slice(-2000);
    });
    onSpawn(server);
    let failed;
    server.on('error', (error) => {
      failed = error;
    });
    while (server.exitCode === null) {
      if (await answering(origin)) return server;
      if (failed) throw failed;
      if (Date.now() > deadline) throw new Error('the dev server did not come up in 2 minutes');
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    // Each server empties .react-router/types as it starts, and crashes if another is writing there.
    if (attempt < 4 && /\bE[A-Z]+: .*\.react-router\/types/.test(errors)) continue;
    throw new Error(`Development server exited ${server.exitCode} before becoming ready.\n${errors.trim()}`);
  }
}

/** Stop a server from startDevServer (its whole process group). */
export function stopDevServer(server) {
  if (!server?.pid) return;
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
}
