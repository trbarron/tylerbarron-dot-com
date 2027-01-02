// Pure drill state machine: no React or clock, so tests can step through it.

import { formatLine } from './pgn-tree';
import type { PathStep } from './scheduler';
import { multiplier } from './scoring';
import { recordStat } from './stats';
import {
  OPPONENT_ANIMATION_MS,
  RESET_ANIMATION_MS,
  STRIKES,
  type AnswerLog,
  type MissRecord,
  type PositionKey,
  type PositionStats,
  type Repertoire,
  type RepertoireEdge,
  type RepertoireNode,
  type RunResult,
} from './types';

type DrillStatus =
  | 'opponent'
  | 'player'
  /** After a miss: the book move is shown; playing it goes on. */
  | 'revealed'
  | 'between'
  | 'over';

export interface PlayedMove {
  san: string;
  uci: string;
  /** Moves before the line's start are shown but weren't drilled. */
  by: 'prefix' | 'player' | 'opponent';
}

export interface Feedback {
  tone: 'good' | 'bad' | 'info';
  text: string;
  comment?: string;
}

interface LineState {
  label: string;
  startFen: string;
  moves: PlayedMove[];
  key: PositionKey;
  fen: string;
  lastMove?: [string, string];
  visited: PositionKey[];
  playerMoves: number;
  opponentMoves: number;
}

export interface RunOptions {
  /** Off for Practice misses: no clock and no strikes. */
  timed: boolean;
  clockMs: number;
  maxPlayerMoves: number;
}

export interface RunState {
  status: DrillStatus;
  line: LineState;
  clockStart: number | null;
  deadline: number | null;
  strikes: number;
  score: number;
  streak: number;
  longestStreak: number;
  correct: number;
  attempts: number;
  linesCompleted: number;
  moveTimes: number[];
  misses: MissRecord[];
  feedback: Feedback | null;
  hint: string[];
  /** Bumped to put the board's pieces back after a wrong move. */
  resetKey: number;
  seenThisRun: Set<PositionKey>;
  stats: PositionStats;
  struckOut: boolean;
  answers: AnswerLog[];
}

/** A new line's pieces slide back into place, then a moment to take in the position before the clock starts. */
const START_GRACE_MS = RESET_ANIMATION_MS + 150;

const EMPTY_LINE: LineState = {
  label: '',
  startFen: '',
  moves: [],
  key: '',
  fen: '',
  visited: [],
  playerMoves: 0,
  opponentMoves: 0,
};

export function newRun(stats: PositionStats): RunState {
  return {
    status: 'between',
    line: EMPTY_LINE,
    clockStart: null,
    deadline: null,
    strikes: 0,
    score: 0,
    streak: 0,
    longestStreak: 0,
    correct: 0,
    attempts: 0,
    linesCompleted: 0,
    moveTimes: [],
    misses: [],
    feedback: null,
    hint: [],
    resetKey: 0,
    seenThisRun: new Set(),
    stats,
    struckOut: false,
    answers: [],
  };
}

function squares(uci: string): [string, string] {
  return [uci.slice(0, 2), uci.slice(2, 4)];
}

function clockFrom(now: number, opts: RunOptions, delay: number) {
  if (!opts.timed) return { clockStart: null, deadline: null };
  const clockStart = now + delay;
  return { clockStart, deadline: clockStart + opts.clockMs };
}

function playerTurn(state: RunState, node: RepertoireNode, opts: RunOptions, now: number, delay: number): RunState {
  if (!node.edges.length) return endLine(state);
  return { ...state, status: 'player', ...clockFrom(now, opts, delay) };
}

function endLine(state: RunState): RunState {
  return {
    ...state,
    status: 'between',
    clockStart: null,
    deadline: null,
    linesCompleted: state.linesCompleted + 1,
  };
}

export interface LineStart {
  key: PositionKey;
  path: PathStep[];
  label: string;
}

export function startLine(state: RunState, rep: Repertoire, start: LineStart, opts: RunOptions, now: number): RunState {
  const node = rep.nodes[start.key];
  const last = start.path[start.path.length - 1];
  const line: LineState = {
    label: start.label,
    startFen: rep.nodes[rep.rootKey].fen,
    moves: start.path.map((s) => ({ san: s.san, uci: s.uci, by: 'prefix' })),
    key: start.key,
    fen: node.fen,
    lastMove: last ? squares(last.uci) : undefined,
    visited: [...start.path.map((s) => s.fromKey), start.key],
    playerMoves: 0,
    opponentMoves: 0,
  };
  const next: RunState = { ...state, line, feedback: null, hint: [], clockStart: null, deadline: null };
  if (node.turn !== rep.side) {
    return node.edges.length ? { ...next, status: 'opponent' } : endLine(next);
  }
  return playerTurn(next, node, opts, now, START_GRACE_MS);
}

export function opponentMoved(
  state: RunState,
  rep: Repertoire,
  edge: Pick<RepertoireEdge, 'uci' | 'san' | 'nextKey'>,
  opts: RunOptions,
  now: number,
): RunState {
  if (state.status !== 'opponent') return state;
  const node = rep.nodes[edge.nextKey];
  const line: LineState = {
    ...state.line,
    moves: [...state.line.moves, { san: edge.san, uci: edge.uci, by: 'opponent' }],
    key: edge.nextKey,
    fen: node.fen,
    lastMove: squares(edge.uci),
    visited: [...state.line.visited, edge.nextKey],
    opponentMoves: state.line.opponentMoves + 1,
  };
  const next = { ...state, line };
  if (state.line.visited.includes(edge.nextKey)) return endLine(next);
  return playerTurn(next, node, opts, now, OPPONENT_ANIMATION_MS);
}

function lineText(line: LineState): string {
  return formatLine(
    line.startFen,
    line.moves.map((m) => m.san),
  );
}

type Answer = Pick<AnswerLog, 'key' | 'outcome' | 'played' | 'book' | 'points'>;

function logAnswer(state: RunState, at: number, answer: Answer): AnswerLog[] {
  const moves = state.line.moves.map((m) => m.san);
  const ms = state.clockStart === null ? null : Math.max(0, at - state.clockStart);
  return [...state.answers, { ...answer, at, moves, kind: 'book', ms, streak: state.streak }];
}

function rightAnswer(state: RunState) {
  const points = multiplier(state.streak);
  const streak = state.streak + 1;
  return {
    points,
    score: state.score + points,
    correct: state.correct + 1,
    attempts: state.attempts + 1,
    streak,
    longestStreak: Math.max(state.longestStreak, streak),
  };
}

/**
 * A wrong move or a timeout: show the book move. The final strike marks `struckOut`; the run ends
 * once the answer is played (see `playerMoved`, `afterLine`).
 */
function missed(state: RunState, rep: Repertoire, played: string, at: number): RunState {
  const node = rep.nodes[state.line.key];
  const { key, fen } = node;
  const book = node.edges.map((e) => e.san);
  const comment = node.edges.find((e) => e.comment)?.comment;
  const outcome = played === 'Time' ? 'time' : 'wrong';
  const shown: RunState = {
    ...state,
    status: 'revealed',
    feedback: { tone: 'bad', text: `${outcome === 'time' ? 'Time' : 'Missed'} — try ${book.join(' or ')}`, comment },
    hint: node.edges.map((e) => e.uci),
    resetKey: state.resetKey + 1,
  };
  if (state.status === 'revealed') return shown;
  // Untimed practice has no strikes.
  const strikes = state.deadline === null ? state.strikes : state.strikes + 1;
  return {
    ...shown,
    clockStart: null,
    deadline: null,
    strikes,
    struckOut: strikes >= STRIKES,
    streak: 0,
    attempts: state.attempts + 1,
    misses: [...state.misses, { key, fen, line: lineText(state.line), played, book, comment }],
    answers: logAnswer(state, at, { key, outcome, played, book, points: 0 }),
    stats: recordStat(state.stats, key, null),
    seenThisRun: new Set(state.seenThisRun).add(key),
  };
}

interface PlayerMove {
  uci: string;
  san: string;
}

/** The player moved on the board. */
export function playerMoved(
  state: RunState,
  rep: Repertoire,
  move: PlayerMove,
  opts: RunOptions,
  now: number,
): RunState {
  if (state.deadline !== null && now >= state.deadline) return timedOut(state, rep);
  if (state.status !== 'player' && state.status !== 'revealed') return state;

  const node = rep.nodes[state.line.key];
  const edge = node.edges.find((e) => e.uci === move.uci);
  if (!edge) return missed(state, rep, move.san, now);

  const line: LineState = {
    ...state.line,
    moves: [...state.line.moves, { san: edge.san, uci: edge.uci, by: 'player' }],
    key: edge.nextKey,
    fen: rep.nodes[edge.nextKey].fen,
    lastMove: squares(edge.uci),
    visited: [...state.line.visited, edge.nextKey],
    playerMoves: state.line.playerMoves + 1,
  };

  let next: RunState = { ...state, line, hint: [], clockStart: null, deadline: null };
  if (state.status === 'player') {
    const ms = state.clockStart === null ? 0 : Math.max(0, now - state.clockStart);
    const { points, ...scored } = rightAnswer(state);
    next = {
      ...next,
      ...scored,
      moveTimes: [...state.moveTimes, ms],
      stats: recordStat(state.stats, node.key, ms),
      answers: logAnswer(state, now, {
        key: node.key,
        outcome: 'right',
        played: edge.san,
        book: node.edges.map((e) => e.san),
        points,
      }),
      seenThisRun: new Set(state.seenThisRun).add(node.key),
      feedback: { tone: 'good', text: `Correct +${points}`, comment: edge.comment },
    };
  } else {
    next = { ...next, feedback: edge.comment ? { tone: 'info', text: edge.san, comment: edge.comment } : null };
  }

  // The last strike's answer, played: a short pause, then the run is over.
  if (state.struckOut) return { ...next, status: 'between' };

  const after = rep.nodes[edge.nextKey];
  const over =
    !after.edges.length || state.line.visited.includes(edge.nextKey) || line.playerMoves >= opts.maxPlayerMoves;
  return over ? endLine(next) : { ...next, status: 'opponent' };
}

/** The clock ran out. */
export function timedOut(state: RunState, rep: Repertoire): RunState {
  return state.status === 'player' ? missed(state, rep, 'Time', state.deadline ?? 0) : state;
}

/** The pause after a line is over: the next line, or the end after the last strike. */
export function afterLine(state: RunState, next: (s: RunState) => RunState): RunState {
  if (state.status !== 'between') return state;
  return state.struckOut ? endRun(state) : next(state);
}

/** End the run now (End run). */
export function endRun(state: RunState): RunState {
  return { ...state, status: 'over', clockStart: null, deadline: null };
}

export function runResult(state: RunState): RunResult {
  return {
    score: state.score,
    correct: state.correct,
    attempts: state.attempts,
    linesCompleted: state.linesCompleted,
    longestStreak: state.longestStreak,
    moveTimes: state.moveTimes,
    misses: state.misses,
    struckOut: state.struckOut,
  };
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function accuracy(correct: number, attempts: number): number | null {
  return attempts ? Math.round((correct / attempts) * 100) : null;
}
