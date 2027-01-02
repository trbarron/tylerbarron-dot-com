// Maia for the opponent and Stockfish for the review. Client only: import this
// dynamically from a hook, never from a file the server renders. Each engine
// loads the first time it's asked for.

import { Chess } from 'chess.js';
import { sample } from '~/utils/chess/maia/maia-encoding';
import { MaiaEngine, type DownloadProgress } from '~/utils/chess/maia/maia-engine';
import { STOCKFISH_VERSION } from '~/utils/chess/stockfish';
import { StockfishPool } from '~/utils/chess/stockfish-pool';
import { positionKey } from '~/features/opening-blitz/lib/pgn-tree';
import { DEPTH, type Scores } from './game';

export interface GameEngines {
  /** Maia's move (UCI) for the side to move, sampled at `elo`. Throws if Maia can't load. */
  reply(fen: string, elo: number): Promise<string>;
  /** Stockfish's score of every legal move; null if it fails. */
  scores(fen: string): Promise<Scores | null>;
  readonly versions: { maia: string; stockfish: string; depth: number };
  terminate(): void;
}

/**
 * Scripted engines for journeys on the dev server: `replies` and `scores` are
 * keyed by position (the first four FEN fields). Scores wait for `hold`, so a
 * journey can leave a review part way. Production builds drop this.
 */
export interface EngineFixture {
  hold?: Promise<void>;
  replies: Record<string, string>;
  scores: Record<string, Record<string, number>>;
}

declare global {
  interface Window {
    __beyondTheBookFixture?: EngineFixture;
  }
}

const legal = (fen: string) => new Chess(fen).moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? ''));

function fixtureEngines(fixture: EngineFixture): GameEngines {
  return {
    async reply(fen) {
      const uci = fixture.replies[positionKey(fen)];
      if (!uci) throw new Error('No scripted reply');
      return uci;
    },
    async scores(fen) {
      await fixture.hold;
      const s = fixture.scores[positionKey(fen)];
      return s ? new Map(Object.entries(s)) : null;
    },
    versions: { maia: 'fixture', stockfish: 'fixture', depth: DEPTH },
    terminate() {},
  };
}

export function createEngines(onProgress?: (p: DownloadProgress) => void): GameEngines {
  if (import.meta.env.DEV && typeof window !== 'undefined' && window.__beyondTheBookFixture) {
    return fixtureEngines(window.__beyondTheBookFixture);
  }
  let maia: MaiaEngine | null = null;
  let stockfish: StockfishPool | null = null;
  return {
    async reply(fen, elo) {
      maia ??= new MaiaEngine({ onProgress });
      const [moves] = await maia.predict([{ fen, legal: legal(fen), eloSelf: elo, eloOppo: elo }]);
      const uci = sample(moves ?? [], Math.random);
      if (!uci) throw new Error('Maia returned no move');
      return uci;
    },
    async scores(fen) {
      const moves = legal(fen);
      if (!moves.length) return null;
      try {
        stockfish ??= new StockfishPool(1);
        await stockfish.ready();
        return await stockfish.score(fen, moves, DEPTH);
      } catch {
        return null;
      }
    },
    versions: { maia: 'maia3-23m', stockfish: STOCKFISH_VERSION, depth: DEPTH },
    terminate() {
      maia?.terminate();
      stockfish?.terminate();
      maia = null;
      stockfish = null;
    },
  };
}
