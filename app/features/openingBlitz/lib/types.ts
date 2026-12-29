// See docs/opening-blitz.md.

export type Side = 'white' | 'black';

/** A position's first four FEN fields (pieces, turn, castling, en passant), so transpositions merge. */
export type PositionKey = string;

export interface RepertoireEdge {
  uci: string;
  san: string;
  nextKey: PositionKey;
  /** The PGN {comment} after this move, merged across games, capped at 280 characters. */
  comment?: string;
  /** An annotation symbol: !, ?, !?, ?!, !!, ?? */
  nag?: string;
  /** Distinct root-to-leaf lines through this edge. */
  lineCount: number;
}

export interface RepertoireNode {
  key: PositionKey;
  fen: string;
  turn: Side;
  /** Shortest ply count across transpositions. */
  minPly: number;
  edges: RepertoireEdge[];
}

export type RepertoireSource = 'pgn' | 'lichess-study' | 'starter';

export interface RepertoireStats {
  /** Positions where the player has a move to find. */
  positionCount: number;
  lineCount: number;
  maxDepthPlies: number;
}

export interface Repertoire {
  revision?: string;
  id: string;
  name: string;
  side: Side;
  source: RepertoireSource;
  rootKey: PositionKey;
  nodes: Record<PositionKey, RepertoireNode>;
  stats: RepertoireStats;
  createdAt: number;
}

export type RepertoireSummary = Omit<Repertoire, 'nodes'>;

export type InputMode = 'board' | 'type';

export interface DrillConfig {
  mode: 'timed' | 'study' | 'recognition';
  inputMode: InputMode;
  /** Opening branches to drill (Branch ids); null drills everything. */
  branches: string[] | null;
  replyMode: 'lichess' | 'adaptive';
  /** Also weight adaptive practice by Maia's predictions at `elo`. */
  maiaWeighting: boolean;
  elo: number;
  deviations: boolean;
}

export const DEFAULT_CONFIG: DrillConfig = {
  mode: 'timed',
  inputMode: 'board',
  branches: null,
  replyMode: 'lichess',
  maiaWeighting: true,
  elo: 1500,
  deviations: false,
};

export const CLOCK_SECONDS = 5;
export const STRIKES = 3;
export const MULTIPLIER_EVERY = 5;
export const MAX_MULTIPLIER = 5;

export const ELO_MIN = 600;
export const ELO_MAX = 2600;
export const DEVIATION_RATE = 0.15;
export const OPPONENT_ANIMATION_MS = 180;
export const RESET_ANIMATION_MS = 400;

export interface PositionStat {
  seen: number;
  missed: number;
  /** Mean response time of correct answers. */
  avgMs: number;
  /** The last few answers, oldest first: the time in ms, or null for a miss (see stats.ts). */
  recent?: (number | null)[];
}

export type PositionStats = Record<PositionKey, PositionStat>;

export interface AnswerLog {
  /** Study corrections and retries stay in the log without changing the review interval. */
  assisted?: boolean;
  revealed?: boolean;
  at: number;
  key: PositionKey;
  /** The moves to it, in SAN from the starting position. */
  moves: string[];
  kind: 'book' | 'offBook' | 'recognition';
  /** Never changes stats or the review schedule. */
  recognition?: import('./recognition').RoundResult;
  /** 'unchecked': an off-book reply Stockfish couldn't grade. */
  outcome: 'right' | 'wrong' | 'time' | 'unchecked';
  /** What was played: a move in SAN, "Time" or "Out of book". */
  played: string;
  /** The right moves: the repertoire's, or Stockfish's best off book (empty when not known). */
  book: string[];
  /** From the clock starting to the answer; null untimed. */
  ms: number | null;
  points: number;
  /** Right answers in a row before this one. */
  streak: number;
}

export interface RunLog {
  bookSnapshot?: Pick<Repertoire, 'name' | 'side' | 'revision'>;
  study?: 'line' | 'due' | 'recognition';
  id: string;
  repertoireId: string;
  startedAt: number;
  endedAt: number | null;
  timed: boolean;
  review: PositionKey[] | null;
  config: DrillConfig;
  engines: 'off' | 'ready' | 'failed';
  result: Omit<RunResult, 'misses' | 'moveTimes'> | null;
}

export interface StoredAnswer extends AnswerLog {
  recall?: import('./reviews').Recall;
  runId: string;
  repertoireId: string;
}

export interface MissRecord {
  key: PositionKey;
  fen: string;
  line: string;
  /** What the player did: a move in SAN, "Time" or "Out of book". */
  played: string;
  /** The right moves here, in SAN: the repertoire's, or Stockfish's after a deviation. */
  book: string[];
  comment?: string;
  inBook: boolean;
}

export interface RunResult {
  score: number;
  correct: number;
  attempts: number;
  linesCompleted: number;
  longestStreak: number;
  moveTimes: number[];
  misses: MissRecord[];
  struckOut: boolean;
}

export interface Standing {
  rank: number;
  username: string;
  total: number;
}

/** The shared leaderboard. */
export interface Standings {
  /** Every run's points, named players or not. */
  total: number;
  runs: number;
  players: number;
  top: Standing[];
  you: Standing | null;
}

/** This browser's username, and the secret that proves it. */
export interface Player {
  username: string;
  token: string;
}
