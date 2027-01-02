import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startDevServer, stopDevServer } from '../../scripts/lib/dev-server.mjs';

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
  });

// Fails with the given message on its first start, then serves.
const SCRIPT = `
const fs = require('node:fs');
const [port, log, message] = process.argv.slice(1);
fs.appendFileSync(log, 'start\\n');
if (fs.readFileSync(log, 'utf8') === 'start\\n') { console.error(message); process.exit(1); }
require('node:http').createServer((_, res) => res.end('ok')).listen(port, '127.0.0.1');
`;

describe('starting a dev server beside another in the same checkout', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-server-'));
  let server: Awaited<ReturnType<typeof startDevServer>> = null;
  afterEach(() => stopDevServer(server));

  const start = async (name: string, message: string) => {
    const log = path.join(dir, name);
    const port = await freePort();
    const starting = startDevServer({
      root: dir,
      origin: `http://127.0.0.1:${port}`,
      command: [process.execPath, '-e', SCRIPT, '{port}', log, message],
      log: () => {},
    });
    return { starting, starts: () => fs.readFileSync(log, 'utf8').split('\n').length - 1 };
  };

  // React Router empties this folder and writes it again on every start.
  it.each([
    "Error: ENOTEMPTY: directory not empty, rmdir '/site/.react-router/types/app'",
    "Error: ENOENT: no such file or directory, open '/site/.react-router/types/+future.ts'",
    "Error: ENOTDIR: not a directory, rmdir '/site/.react-router/types/+future.ts'",
  ])('starts again after %s', async (message) => {
    const { starting, starts } = await start(message.slice(7, 13), message);
    server = await starting;
    expect(starts()).toBe(2);
  });

  it('reports any other crash without starting again', async () => {
    const { starting, starts } = await start('other', "Error: ENOENT: no such file, open '/site/app/root.tsx'");
    await expect(starting).rejects.toThrow('app/root.tsx');
    expect(starts()).toBe(1);
  });
});
