// Maia and Stockfish for a run, loaded only when a run turns on Maia weighting
// or deviations. Client-only: import this dynamically from a hook, never at
// module scope of a file the server renders.

import { Chess } from 'chess.js';
import { MaiaEngine, type DownloadProgress } from '~/utils/chess/maia/maiaEngine';
import { StockfishPool } from '~/utils/chess/stockfishPool';
import type { MovePrediction } from './deviation';

/** Deep enough to tell a sound reply from a blunder, quick enough to keep the run moving. */
const GRADE_DEPTH = 10;

function legalMoves(fen: string): string[] {
  return new Chess(fen).moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? ''));
}

export class BlitzEngines {
  private maia: MaiaEngine | null = null;
  private stockfish: StockfishPool | null = null;
  private predictions = new Map<string, Promise<MovePrediction[]>>();

  constructor({
    maia,
    stockfish,
    onProgress,
  }: {
    maia: boolean;
    stockfish: boolean;
    onProgress?: (p: DownloadProgress) => void;
  }) {
    if (maia) this.maia = new MaiaEngine({ onProgress });
    if (stockfish) this.stockfish = new StockfishPool(1);
  }

  /** Resolves once every engine asked for has loaded. */
  async ready(): Promise<void> {
    await Promise.all([this.maia?.ready, this.stockfish?.ready()]);
  }

  /** Maia's moves for the side to move at `elo`, most likely first. Cached per position and rating. */
  predict(fen: string, elo: number): Promise<MovePrediction[]> {
    const maia = this.maia;
    if (!maia) return Promise.resolve([]);
    const cacheKey = `${fen.split(' ').slice(0, 4).join(' ')}|${elo}`;
    let cached = this.predictions.get(cacheKey);
    if (!cached) {
      cached = maia
        .predict([{ fen, legal: legalMoves(fen), eloSelf: elo, eloOppo: elo }])
        .then(([moves]) => moves ?? []);
      // A failure isn't cached, so the next turn tries again.
      cached.catch(() => this.predictions.delete(cacheKey));
      this.predictions.set(cacheKey, cached);
    }
    return cached;
  }

  /** Maia's probability of each move, for weighting book replies. */
  async probabilities(fen: string, elo: number): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    for (const p of await this.predict(fen, elo)) out[p.uci] = p.prob;
    return out;
  }

  /** Stockfish's score for every legal move (centipawns, mover's side); null if it fails. */
  async scores(fen: string): Promise<Map<string, number> | null> {
    if (!this.stockfish) return null;
    try {
      return await this.stockfish.score(fen, legalMoves(fen), GRADE_DEPTH);
    } catch {
      return null;
    }
  }

  terminate() {
    this.maia?.terminate();
    this.stockfish?.terminate();
  }
}
