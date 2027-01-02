import type { ScoreResult } from '~/contracts/blunder-watch';

export type { Flag, LeaderboardEntry, ScoreResult, SubmitResponse } from '~/contracts/blunder-watch';

export type GamePhase = 'pregame' | 'playing' | 'finished';

export interface BlunderWatchGame {
  gameNumber: number;
  date: string; // YYYY-MM-DD
  whiteElo: number;
  blackElo: number;
  moves: string[]; // SAN notation, 0-indexed
  blunderCount: number;
  blunderIndices: number[]; // 0-based plies; sent for live feedback, re-validated server-side
  evals: number[]; // centipawns after each move, White-positive
  pacing: number[]; // ms per move (pre-computed server-side)
  gameUrl?: string;
}

export type BlunderResult = ScoreResult['blunderResults'][number];
export type BlunderOutcome = BlunderResult['outcome'];
