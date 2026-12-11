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

export type ClockSeconds = 3 | 5 | 10;
export type StartMode = 'sprint' | 'full';
/** Moves on the board, or typed in SAN. */
export type InputMode = 'board' | 'type';

export interface DrillConfig {
  /** The shot clock, remembered separately for each input mode. */
  clock: Record<InputMode, ClockSeconds>;
  inputMode: InputMode;
  /** Hide the board's a–h and 1–8 labels. */
  hideCoordinates: boolean;
  mode: StartMode;
  /** Opening branches to drill (Branch ids); null drills everything. */
  branches: string[] | null;
  /** Weight the opponent's replies by how often Maia expects them at `elo`. */
  maiaWeighting: boolean;
  elo: number;
  /** Sometimes have the opponent leave the repertoire. */
  deviations: boolean;
}

export const DEFAULT_CONFIG: DrillConfig = {
  clock: { board: 5, type: 5 },
  inputMode: 'board',
  hideCoordinates: false,
  mode: 'sprint',
  branches: null,
  maiaWeighting: false,
  elo: 1500,
  deviations: false,
};

export const CLOCK_CHOICES: ClockSeconds[] = [3, 5, 10];
export const STRIKES = 3;
export const ELO_MIN = 600;
export const ELO_MAX = 2600;
/** Share of lines with an out-of-book deviation, when deviations are on. */
export const DEVIATION_RATE = 0.15;
/** Branch Sprint stops a line after this many player moves. */
export const SPRINT_PLAYER_MOVES = 6;
/** How long the opponent's move takes to animate. */
export const OPPONENT_ANIMATION_MS = 180;

/** Per-position practice history, kept across runs. */
export interface PositionStat {
  seen: number;
  missed: number;
  /** Mean response time of correct answers. */
  avgMs: number;
}

export type PositionStats = Record<PositionKey, PositionStat>;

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
