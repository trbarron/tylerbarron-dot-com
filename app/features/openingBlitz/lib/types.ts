// Opening Blitz: a repertoire as a graph of positions, and the drill's settings
// and results. See docs/opening-blitz.md.

export type Side = 'white' | 'black';

/** A position's first four FEN fields (pieces, turn, castling, en passant), so transpositions merge. */
export type PositionKey = string;

export interface RepertoireEdge {
  /** e.g. "e2e4" */
  uci: string;
  /** e.g. "e4" */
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
  /** A full FEN for the position, for the board. */
  fen: string;
  turn: Side;
  /** Fewest plies from the root; transpositions keep the shortest. */
  minPly: number;
  edges: RepertoireEdge[];
}

export type RepertoireSource = 'pgn' | 'lichess-study' | 'starter';

export interface RepertoireStats {
  /** Positions where the player has a move to find. */
  positionCount: number;
  /** Distinct root-to-leaf lines. */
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

/** A saved repertoire without its graph, for lists. */
export type RepertoireSummary = Omit<Repertoire, 'nodes'>;

/** Moves on the board, or typed in SAN. */
export type InputMode = 'board' | 'type';

export interface DrillConfig {
  /** Timed runs score; Study is untimed and picks a starting move; Recognition plays curated position pairs. */
  mode: 'timed' | 'study' | 'recognition';
  inputMode: InputMode;
  /** Opening branches to drill (Branch ids); null drills everything. */
  branches: string[] | null;
  replyMode: 'lichess' | 'adaptive';
  /** Also weight adaptive practice by Maia's predictions at `elo`. */
  maiaWeighting: boolean;
  elo: number;
  /** Sometimes have the opponent leave the repertoire. */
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

/** The shot clock per move. */
export const CLOCK_SECONDS = 5;
export const STRIKES = 3;
/** The score multiplier goes up by one every this many moves in a row, up to MAX_MULTIPLIER. */
export const MULTIPLIER_EVERY = 5;
export const MAX_MULTIPLIER = 5;

export const ELO_MIN = 600;
export const ELO_MAX = 2600;
/** Share of lines with an out-of-book deviation, when deviations are on. */
export const DEVIATION_RATE = 0.15;
/** How long the opponent's move takes to animate. */
export const OPPONENT_ANIMATION_MS = 180;
/** How long the pieces take to slide back for the next line. */
export const RESET_ANIMATION_MS = 400;

/** Per-position practice history, kept across runs. */
export interface PositionStat {
  seen: number;
  missed: number;
  /** Mean response time of correct answers. */
  avgMs: number;
  /** The last few answers, oldest first: the time in ms, or null for a miss (see stats.ts). */
  recent?: (number | null)[];
}

export type PositionStats = Record<PositionKey, PositionStat>;

/** One answer, as logged for reports: every run's, timed or not. */
export interface AnswerLog {
  /** Study corrections and retries stay in the log without changing the review interval. */
  assisted?: boolean;
  revealed?: boolean;
  /** When it was given (epoch ms). */
  at: number;
  /** The position asked: a repertoire position, or the one the opponent's off-book move left. */
  key: PositionKey;
  /** The moves to it, in SAN from the starting position. */
  moves: string[];
  /** 'book': a repertoire position; 'offBook': after the opponent left the book; 'recognition': a curated card. */
  kind: 'book' | 'offBook' | 'recognition';
  /** A Recognition round's three parts. Never changes stats or the review schedule. */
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

/** A run, as logged for reports. */
export interface RunLog {
  bookSnapshot?: Pick<Repertoire, 'name' | 'side' | 'revision'>;
  study?: 'line' | 'due' | 'recognition';
  id: string;
  repertoireId: string;
  startedAt: number;
  /** Null until the run ends (and for a run left mid-way). */
  endedAt: number | null;
  timed: boolean;
  /** Practice runs: the positions practised. */
  review: PositionKey[] | null;
  config: DrillConfig;
  /** Whether Maia/Stockfish were loaded and used, off, or failed to load. */
  engines: 'off' | 'ready' | 'failed';
  result: Omit<RunResult, 'misses' | 'moveTimes'> | null;
}

/** An answer as stored: the log entry with its run and repertoire. */
export interface StoredAnswer extends AnswerLog {
  recall?: import('./reviews').Recall;
  runId: string;
  repertoireId: string;
}

export interface MissRecord {
  key: PositionKey;
  fen: string;
  /** The line up to the position, in SAN with move numbers. */
  line: string;
  /** What the player did: a move in SAN, "Time" or "Out of book". */
  played: string;
  /** The right moves here, in SAN: the repertoire's, or Stockfish's after a deviation. */
  book: string[];
  comment?: string;
  /** A repertoire position, so it can be practiced again (not an off-book one). */
  inBook: boolean;
}

export interface RunResult {
  score: number;
  correct: number;
  attempts: number;
  linesCompleted: number;
  longestStreak: number;
  /** Response time of each correct move. */
  moveTimes: number[];
  misses: MissRecord[];
  /** The run ended on the third strike, rather than by End run. */
  struckOut: boolean;
}

/** A leaderboard row: a player's points over all their runs. */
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
  /** The signed-in player's row, if they have points. */
  you: Standing | null;
}

/** This browser's username, and the secret that proves it. */
export interface Player {
  username: string;
  token: string;
}
