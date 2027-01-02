import { createStockfishWorker } from '~/utils/chess/stockfish';
import { parseMultiPV, type CandidateMove, shuffle } from './move-parser';

type EngineState = 'uninitialized' | 'ready' | 'analyzing' | 'error';

class EngineTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineTimeoutError';
  }
}

export function isEngineTimeoutError(err: unknown): err is EngineTimeoutError {
  return err instanceof EngineTimeoutError;
}

interface PendingAnalysis {
  resolve: (moves: CandidateMove[]) => void;
  reject: (err: Error) => void;
  lines: string[];
  fen: string;
  timeoutId: ReturnType<typeof setTimeout>;
}

const INIT_TIMEOUT_MS = 45000;
const ANALYZE_TIMEOUT_BUFFER_MS = 8000;

export class StockfishEngine {
  private worker: Worker | null = null;
  private cleanupBlob: (() => void) | null = null;
  private state: EngineState = 'uninitialized';
  /** The start under way or finished. Callers share it: a second worker would mean a second 7 MB download. */
  private starting: Promise<void> | null = null;
  private startTimer: ReturnType<typeof setTimeout> | undefined;
  private onReady: (() => void) | null = null;
  private pending: PendingAnalysis | null = null;

  /** Start the engine, unless it's already started or starting. After a failure, the next call starts afresh. */
  init(): Promise<void> {
    if (this.state === 'error') this.starting = null;
    this.starting ??= this.start();
    return this.starting;
  }

  private start(): Promise<void> {
    return new Promise((resolve, reject) => {
      const fail = (err: Error) => {
        this.failPending(err);
        this.terminate();
        this.state = 'error';
        reject(err);
      };
      this.startTimer = setTimeout(() => fail(new EngineTimeoutError('Engine init timed out')), INIT_TIMEOUT_MS);
      this.onReady = resolve;

      try {
        const { worker, cleanup } = createStockfishWorker();
        this.worker = worker;
        this.cleanupBlob = cleanup;
        worker.onmessage = this.handleMessage.bind(this);
        worker.onerror = (e) => fail(new Error(`Engine worker error: ${e.message || 'unknown'}`));
        worker.postMessage('uci');
      } catch (err) {
        fail(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  private failPending(err: Error) {
    if (this.pending) {
      clearTimeout(this.pending.timeoutId);
      this.pending.reject(err);
      this.pending = null;
    }
  }

  private handleMessage(event: MessageEvent<string>) {
    const line = typeof event.data === 'string' ? event.data : String(event.data);

    if (line === 'uciok') {
      this.worker?.postMessage('isready');
      return;
    }

    if (line === 'readyok') {
      clearTimeout(this.startTimer);
      this.state = 'ready';
      this.onReady?.();
      return;
    }

    if (this.pending) {
      if (line.startsWith('info') && line.includes('multipv')) {
        this.pending.lines.push(line);
      }

      if (line.startsWith('bestmove')) {
        const { resolve, lines, fen, timeoutId } = this.pending;
        clearTimeout(timeoutId);
        this.pending = null;
        this.state = 'ready';

        const moves = parseMultiPV(lines, fen);
        resolve(shuffle(moves));
      }
    }
  }

  async analyze(fen: string, movetime: number): Promise<CandidateMove[]> {
    if (this.state !== 'ready') {
      throw new Error('Engine not ready');
    }

    this.state = 'analyzing';

    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        this.failPending(new EngineTimeoutError('Engine analysis timed out'));
        this.state = 'ready';
      }, movetime + ANALYZE_TIMEOUT_BUFFER_MS);

      this.pending = { resolve, reject, lines: [], fen, timeoutId };

      this.worker?.postMessage('setoption name MultiPV value 6');
      this.worker?.postMessage(`position fen ${fen}`);
      this.worker?.postMessage(`go movetime ${movetime}`);
    });
  }

  terminate() {
    clearTimeout(this.startTimer);
    this.starting = null;
    this.onReady = null;
    this.worker?.postMessage('quit');
    this.worker?.terminate();
    this.worker = null;
    this.cleanupBlob?.();
    this.cleanupBlob = null;
    this.state = 'uninitialized';
    this.pending = null;
  }

  get isReady(): boolean {
    return this.state === 'ready';
  }
}

// Singleton per page load
let engine: StockfishEngine | null = null;

export function getEngine(): StockfishEngine {
  if (!engine) engine = new StockfishEngine();
  return engine;
}

// Determine appropriate think time based on device capability
export function getThinkTime(): number {
  if (typeof navigator === 'undefined') return 2000;
  return (navigator.hardwareConcurrency ?? 4) < 4 ? 1000 : 2000;
}
