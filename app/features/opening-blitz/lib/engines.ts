// Client-only: import dynamically from a hook, never at module scope of an SSR file.

import { Chess } from 'chess.js';
import { MaiaEngine, type DownloadProgress } from '~/utils/chess/maia/maia-engine';

function legalMoves(fen: string): string[] {
  return new Chess(fen).moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? ''));
}

export class BlitzEngine {
  private maia: MaiaEngine;
  private cache = new Map<string, Promise<Record<string, number>>>();

  constructor(onProgress: (p: DownloadProgress) => void) {
    this.maia = new MaiaEngine({ onProgress });
  }

  get ready() {
    return this.maia.ready;
  }

  /** Maia's probability of each move, for weighting book replies. Cached per position and rating. */
  probabilities(fen: string, elo: number): Promise<Record<string, number>> {
    const cacheKey = `${fen.split(' ').slice(0, 4).join(' ')}|${elo}`;
    let cached = this.cache.get(cacheKey);
    if (!cached) {
      cached = this.maia
        .predict([{ fen, legal: legalMoves(fen), eloSelf: elo, eloOppo: elo }])
        .then(([moves]) => Object.fromEntries((moves ?? []).map((m) => [m.uci, m.prob])));
      // A failure isn't cached, so the next turn tries again.
      cached.catch(() => this.cache.delete(cacheKey));
      this.cache.set(cacheKey, cached);
    }
    return cached;
  }

  terminate() {
    this.maia.terminate();
  }
}
