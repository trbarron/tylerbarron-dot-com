// Client-only: import this dynamically from a handler.

import { PgnError, parsePgn, type ParsedPgn } from './pgnTree';

type WorkerReply = { ok: true; parsed: ParsedPgn } | { ok: false; message: string };

/** parsePgn in a Web Worker; on the main thread if a worker can't start. */
export function parseOffThread(text: string): Promise<ParsedPgn> {
  const here = () => new Promise<ParsedPgn>((resolve) => resolve(parsePgn(text)));
  let worker: Worker;
  try {
    worker = new Worker(new URL('./pgn.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return here();
  }
  return new Promise((resolve, reject) => {
    worker.onmessage = (e: MessageEvent<WorkerReply>) => {
      worker.terminate();
      if (e.data.ok) resolve(e.data.parsed);
      else reject(new PgnError(e.data.message));
    };
    // The worker itself failed (blocked, or its script didn't load): parse here instead.
    worker.onerror = (e) => {
      e.preventDefault();
      worker.terminate();
      here().then(resolve, reject);
    };
    worker.postMessage(text);
  });
}
