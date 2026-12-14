// A run of the drill as plain state transitions: a move comes in (the
// player's, the opponent's, a timeout, an engine verdict) and the next state
// comes out. useOpeningBlitz drives it with timers and the engines; this file
// has no React and no clock of its own, so tests can step through it.

import { Chess } from 'chess.js';
import { formatLine, positionKey } from './pgnTree';
import type { PathStep } from './scheduler';
import type { OffBookGrade } from './deviation';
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

export type DrillStatus =
  /** The opponent is choosing (or animating) a move. */
  | 'opponent'
  /** The player's turn, on the clock. */
  | 'player'
  /** After a miss: the book move is shown; playing it goes on. */
  | 'revealed'
  /** The opponent left the book: call it, or play a move. On the clock. */
  | 'deviation'
  /** Stockfish is checking the player's reply to a deviation. Off the clock. */
  | 'grading'
  /** A line ended; the next starts shortly. */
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

export interface LineState {
  label: string;
  startFen: string;
  moves: PlayedMove[];
  /** The current repertoire position; null once the opponent has left the book. */
  key: PositionKey | null;
  fen: string;
  lastMove?: [string, string];
  visited: PositionKey[];
  playerMoves: number;
  opponentMoves: number;
  /** From which opponent move this line tries a deviation; null: it doesn't. */
  deviateAt: number | null;
  /** The opponent's off-book move, and the position it left the player in. */
  deviation?: { uci: string; san: string; fen: string };
  /** The player's reply to the deviation, while Stockfish checks it, and when it was played. */
  reply?: PlayerMove & { at: number; ms: number | null };
}

export interface RunOptions {
  /** Off for Practice misses: no clock and no strikes. */
  timed: boolean;
  clockMs: number;
  /** A line stops after this many player moves. */
  maxPlayerMoves: number;
}

export interface RunState {
  status: DrillStatus;
  line: LineState;
  /** When the current answer's clock started and runs out; null while it's stopped. */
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
  /** Book moves to show as arrows after a miss. */
  hint: string[];
  /** Bumped to put the board's pieces back after a wrong move. */
  resetKey: number;
  seenThisRun: Set<PositionKey>;
  stats: PositionStats;
  struckOut: boolean;
  /** Every answer this run, for the log (see AnswerLog). */
  answers: AnswerLog[];
}

/** A new line's pieces slide back into place, then a moment to take in the position before the clock starts. */
const START_GRACE_MS = RESET_ANIMATION_MS + 150;

const EMPTY_LINE: LineState = {
  label: '',
  startFen: '',
  moves: [],
  key: null,
  fen: '',
  visited: [],
  playerMoves: 0,
  opponentMoves: 0,
  deviateAt: null,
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

/** A UCI move's SAN in `fen`, or the UCI if it isn't legal there. */
export function sanOf(fen: string, uci: string): string {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return uci;
  }
}

function fenAfter(fen: string, uci: string): string {
  const chess = new Chess(fen);
  chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return chess.fen();
}

function squares(uci: string): [string, string] {
  return [uci.slice(0, 2), uci.slice(2, 4)];
}

function clockFrom(now: number, opts: RunOptions, delay: number) {
  if (!opts.timed) return { clockStart: null, deadline: null };
  const clockStart = now + delay;
  return { clockStart, deadline: clockStart + opts.clockMs };
}

function bookList(node: RepertoireNode): string {
  return node.edges.map((e) => e.san).join(' or ');
}

/** The player's turn at `node`, or the line's end if there's nothing to answer. */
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
  deviateAt: number | null;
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
    deviateAt: start.deviateAt,
  };
  const next: RunState = { ...state, line, feedback: null, hint: [], clockStart: null, deadline: null };
  if (node.turn !== rep.side) {
    return node.edges.length ? { ...next, status: 'opponent' } : endLine(next);
  }
  // A moment to take in the new position before the clock starts.
  return playerTurn(next, node, opts, now, START_GRACE_MS);
}

/** The opponent played a book move. */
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
  const next = { ...state, line, feedback: state.status === 'opponent' ? state.feedback : null };
  if (state.line.visited.includes(edge.nextKey)) return endLine(next);
  return playerTurn(next, node, opts, now, OPPONENT_ANIMATION_MS);
}

/** The opponent played a move outside the book. */
export function opponentDeviated(state: RunState, uci: string, opts: RunOptions, now: number): RunState {
  if (state.status !== 'opponent') return state;
  const san = sanOf(state.line.fen, uci);
  const fen = fenAfter(state.line.fen, uci);
  const line: LineState = {
    ...state.line,
    moves: [...state.line.moves, { san, uci, by: 'opponent' }],
    key: null,
    fen,
    lastMove: squares(uci),
    opponentMoves: state.line.opponentMoves + 1,
    deviation: { uci, san, fen },
  };
  return { ...state, line, status: 'deviation', ...clockFrom(now, opts, OPPONENT_ANIMATION_MS) };
}

/** Whether this opponent move should try leaving the book. */
export function wantsDeviation(line: LineState): boolean {
  return line.deviateAt !== null && !line.deviation && line.moves.length > 0 && line.opponentMoves >= line.deviateAt;
}

function lineText(line: LineState): string {
  return formatLine(
    line.startFen,
    line.moves.map((m) => m.san),
  );
}

type Answer = Pick<AnswerLog, 'kind' | 'outcome' | 'played' | 'book' | 'points'> & {
  key: PositionKey;
  ms?: number | null;
};

/** The run's answer log with one more answer, given at `at` in the current line (before it changes). */
function logAnswer(state: RunState, at: number, a: Answer): AnswerLog[] {
  const moves = (a.kind === 'offBook' && state.line.reply ? state.line.moves.slice(0, -1) : state.line.moves).map(
    (m) => m.san,
  );
  const ms = a.ms !== undefined ? a.ms : state.clockStart === null ? null : Math.max(0, at - state.clockStart);
  const { key, kind, outcome, played, book, points } = a;
  return [...state.answers, { at, key, moves, kind, outcome, played, book, ms, points, streak: state.streak }];
}

/** A right answer worth `base` points before the streak multiplier. */
function rightAnswer(state: RunState, base: number) {
  const points = base * multiplier(state.streak);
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
 * A strike: a wrong move, a timeout, or a wrong call. The last one marks the run
 * struck out; it ends once the answer has been shown (see `playerMoved`, `afterLine`).
 */
function strike(state: RunState, miss: MissRecord, feedback: Feedback, hint: string[]): RunState {
  const strikes = state.strikes + 1;
  const stats = miss.inBook ? recordStat(state.stats, miss.key, null) : state.stats;
  const seenThisRun = miss.inBook ? new Set(state.seenThisRun).add(miss.key) : state.seenThisRun;
  const next: RunState = {
    ...state,
    strikes,
    streak: 0,
    attempts: state.attempts + 1,
    misses: [...state.misses, miss],
    stats,
    seenThisRun,
    feedback,
    hint,
    clockStart: null,
    deadline: null,
  };
  return strikes >= STRIKES ? { ...next, struckOut: true } : next;
}

/** A miss at a book position: a strike when timed, then the answer is shown. */
function missInBook(state: RunState, rep: Repertoire, played: string, label: string, at: number): RunState {
  const key = state.line.key!;
  const node = rep.nodes[key];
  const book = node.edges.map((e) => e.san);
  const comment = node.edges.find((e) => e.comment)?.comment;
  const feedback: Feedback = { tone: 'bad', text: `${label} — try ${bookList(node)}`, comment };
  const hint = node.edges.map((e) => e.uci);
  const miss: MissRecord = { key, fen: node.fen, line: lineText(state.line), played, book, comment, inBook: true };
  const outcome = played === 'Time' ? 'time' : 'wrong';
  const answers =
    state.status === 'player'
      ? logAnswer(state, at, { key, kind: 'book', outcome, played, book, points: 0 })
      : state.answers;
  const base = { ...state, answers, resetKey: state.resetKey + 1 };
  if (state.status === 'player' && state.deadline !== null) {
    return { ...strike(base, miss, feedback, hint), status: 'revealed' };
  }
  // Untimed practice, or already revealed: show the answer again, no strike.
  if (state.status !== 'player') return { ...base, status: 'revealed', feedback, hint };
  return {
    ...base,
    status: 'revealed',
    feedback,
    hint,
    streak: 0,
    attempts: state.attempts + 1,
    misses: [...state.misses, miss],
    stats: recordStat(state.stats, key, null),
  };
}

export interface PlayerMove {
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
  if (state.status === 'deviation') {
    // The reply stays on the board while Stockfish checks it.
    const line: LineState = {
      ...state.line,
      moves: [...state.line.moves, { san: move.san, uci: move.uci, by: 'player' }],
      fen: fenAfter(state.line.fen, move.uci),
      lastMove: squares(move.uci),
    };
    const ms = state.clockStart === null ? null : Math.max(0, now - state.clockStart);
    return {
      ...state,
      status: 'grading',
      line: { ...line, reply: { ...move, at: now, ms } },
      clockStart: null,
      deadline: null,
    };
  }
  if (state.status !== 'player' && state.status !== 'revealed') return state;

  const node = rep.nodes[state.line.key!];
  const edge = node.edges.find((e) => e.uci === move.uci);
  if (!edge) return missInBook(state, rep, move.san, 'Missed', now);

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
    const { points, ...scored } = rightAnswer(state, 1);
    next = {
      ...next,
      ...scored,
      moveTimes: [...state.moveTimes, ms],
      stats: recordStat(state.stats, node.key, ms),
      answers: logAnswer(state, now, {
        key: node.key,
        kind: 'book',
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
  const at = state.deadline ?? 0;
  if (state.status === 'player') return missInBook(state, rep, 'Time', 'Time', at);
  if (state.status !== 'deviation') return state;
  const miss = offBookMiss(state, 'Time', []);
  const answers = logAnswer(state, at, {
    key: miss.key,
    kind: 'offBook',
    outcome: 'time',
    played: 'Time',
    book: [],
    points: 0,
  });
  const struck = strike(
    { ...state, answers },
    miss,
    { tone: 'bad', text: `Time — ${state.line.deviation?.san} is out of book` },
    [],
  );
  return endLine(struck);
}

function offBookMiss(state: RunState, played: string, book: string[]): MissRecord {
  const fen = state.line.deviation?.fen ?? state.line.fen;
  const moves = state.line.reply ? state.line.moves.slice(0, -1) : state.line.moves;
  return {
    key: positionKey(fen),
    fen,
    line: lineText({ ...state.line, moves }),
    played,
    book,
    inBook: false,
  };
}

/** The player called "Out of book": +2 after a real deviation, a strike while still in book. */
export function calledOutOfBook(state: RunState, rep: Repertoire, now: number): RunState {
  if (state.deadline !== null && now >= state.deadline) return timedOut(state, rep);
  if (state.status === 'player') return missInBook(state, rep, 'Out of book', 'Still in book', now);
  if (state.status !== 'deviation') return state;
  const { points, ...scored } = rightAnswer(state, 2);
  const key = positionKey(state.line.fen);
  const answer: Answer = { key, kind: 'offBook', outcome: 'right', played: 'Out of book', book: [], points };
  return endLine({
    ...state,
    ...scored,
    answers: logAnswer(state, now, answer),
    feedback: { tone: 'good', text: `Out of book: ${state.line.deviation?.san} +${points}` },
  });
}

/** Add Stockfish's best reply to the feedback after an out-of-book call. */
export function withTopReply(state: RunState, san: string | null): RunState {
  if (state.status !== 'between' || !san || !state.feedback) return state;
  return { ...state, feedback: { ...state.feedback, comment: `Stockfish plays ${san}` } };
}

/** Stockfish graded the player's reply to a deviation (null: it couldn't). */
export function graded(state: RunState, grade: OffBookGrade | null): RunState {
  const move = state.line.reply;
  if (state.status !== 'grading' || !move) return state;
  const key = positionKey(state.line.deviation?.fen ?? state.line.fen);
  const answer = (outcome: AnswerLog['outcome'], book: string[], points: number) =>
    logAnswer(state, move.at, { key, kind: 'offBook', outcome, played: move.san, book, points, ms: move.ms });
  if (!grade) {
    return endLine({
      ...state,
      answers: answer('unchecked', [], 0),
      feedback: { tone: 'info', text: 'Couldn’t check that move with Stockfish' },
    });
  }
  const bestSan = sanOf(state.line.deviation?.fen ?? state.line.fen, grade.best);
  if (grade.verdict === 'good') {
    const { points, ...scored } = rightAnswer(state, 1);
    return endLine({
      ...state,
      ...scored,
      answers: answer('right', [bestSan], points),
      feedback: {
        tone: 'good',
        text: `Good off-book move +${points}`,
        comment: grade.best === move.uci ? undefined : `Stockfish plays ${bestSan}`,
      },
    });
  }
  const struck = strike(
    { ...state, answers: answer('wrong', [bestSan], 0) },
    offBookMiss(state, move.san, [bestSan]),
    {
      tone: 'bad',
      text: `Opponent left book — blunder`,
      comment: `${state.line.deviation?.san} was out of book. Stockfish plays ${bestSan}.`,
    },
    [grade.best],
  );
  return endLine(struck);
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
