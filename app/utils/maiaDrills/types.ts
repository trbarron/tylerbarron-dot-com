// Shared types for Marginal Maia Mentor. What crosses the API comes from app/contracts/maiaDrills.ts.
// See docs/maia-drills.md for the design.

import type {
  AnalysisSettings,
  CardMove,
  Deck,
  DeckStats,
  DeckSummary,
  DrillCard,
  GameSource,
  Speed,
} from '~/contracts/maiaDrills';

export type { AnalysisSettings, CardMove, Deck, DeckStats, DeckSummary, DrillCard, GameSource, Speed };

/** One of the user's games, normalized across sources. */
export interface SourceGame {
  id: string;
  url?: string;
  white: string;
  black: string;
  whiteElo: number | null;
  blackElo: number | null;
  userColor: 'w' | 'b';
  speed: Speed;
  /** ms since epoch, when known. */
  playedAt?: number;
  /** Set only for games that did not start from the standard position. */
  startFen?: string;
  san: string[];
}

/**
 * A position counts as already lost when even the stronger player's move
 * leaves the mover down this much (and the game move, being worse, does too):
 * time scrambles and swindle attempts aren't worth drilling.
 */
export const LOST_CP = 700;

// Win-chance defaults match Lichess's "Learn from your mistakes".
export const DEFAULT_SETTINGS: AnalysisSettings = {
  delta: 200,
  thresholdWin: 10,
  alsoGoodWin: 4,
  depth: 12,
  skipMoves: 0,
};

/** Bounds shared by the form and the server-side validation. */
export const LIMITS = {
  delta: { min: 0, max: 1000 },
  thresholdWin: { min: 1, max: 50 },
  alsoGoodWin: { min: 0, max: 20 },
  thresholdCp: { min: 25, max: 1000 },
  depth: { min: 6, max: 20 },
  skipMoves: { min: 0, max: 30 },
  games: { min: 1, max: 500 },
  cardsPerDeck: 1000,
} as const;

/** Maia's training data thins out beyond this range. */
export const MAIA_ELO_RANGE = { min: 600, max: 2600 } as const;
