import vm from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { workerSource } from '~/utils/chess/stockfish';
import { StockfishEngine } from '~/features/multiple-choice-chess/lib/stockfish-engine';

const workers = vi.hoisted(() => [] as FakeWorker[]);
interface FakeWorker {
  onmessage?: (e: { data: string }) => void;
  onerror?: (e: { message: string }) => void;
  postMessage: () => void;
  terminate: ReturnType<typeof vi.fn>;
}

vi.mock('~/utils/chess/stockfish', async (original) => ({
  ...(await original<typeof import('~/utils/chess/stockfish')>()),
  createStockfishWorker: () => {
    const worker: FakeWorker = { postMessage: () => {}, terminate: vi.fn() };
    workers.push(worker);
    return { worker, cleanup: () => {} };
  },
}));

beforeEach(() => {
  vi.useFakeTimers();
  workers.length = 0;
});
afterEach(() => vi.useRealTimers());

describe('the engine worker script', () => {
  function runWorker(fetch: () => Promise<string>) {
    const self: { fetch: () => Promise<string> } = { fetch };
    const importScripts = vi.fn();
    vm.runInNewContext(workerSource('https://cdn.test/engine.js'), { self, importScripts, setTimeout, Promise });
    expect(importScripts).toHaveBeenCalledWith('https://cdn.test/engine.js');
    return self;
  }

  it('downloads again when the connection drops', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue('wasm');
    const result = runWorker(fetch).fetch();
    await vi.runAllTimersAsync();
    await expect(result).resolves.toBe('wasm');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('reports the failure after three tries', async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const result = expect(runWorker(fetch).fetch()).rejects.toThrow('Failed to fetch');
    await vi.runAllTimersAsync();
    await result;
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});

describe('starting the engine', () => {
  it('starts one worker however many callers ask', async () => {
    const engine = new StockfishEngine();
    const starts = [engine.init(), engine.init()];
    expect(workers).toHaveLength(1);
    workers[0].onmessage?.({ data: 'readyok' });
    await Promise.all(starts);
    await engine.init();
    expect(workers).toHaveLength(1);
    expect(engine.isReady).toBe(true);
  });

  it('tells every caller about a failure at once, then can start again', async () => {
    const engine = new StockfishEngine();
    const failures = [engine.init(), engine.init()].map((start) => expect(start).rejects.toThrow('Script error.'));
    workers[0].onerror?.({ message: 'Script error.' });
    await Promise.all(failures);
    expect(workers[0].terminate).toHaveBeenCalled();

    const again = engine.init();
    workers[1].onmessage?.({ data: 'readyok' });
    await again;
    // The first start's timeout must not take down the engine that replaced it.
    await vi.runAllTimersAsync();
    expect(engine.isReady).toBe(true);
  });

  it('gives up on a worker that stays silent', async () => {
    const start = expect(new StockfishEngine().init()).rejects.toThrow('Engine init timed out');
    await vi.runAllTimersAsync();
    await start;
  });
});
