// Beyond the Book: five moves against Maia from where the book ends, then a
// review graded by Stockfish. Spec: docs/opening-training/beyond-the-book.md.
// Everything here is pure; the engines live in ./engines (client only).

import { Chess, DEFAULT_POSITION } from 'chess.js';
import { winDrop } from '~/utils/chess/win-chance';
import { positionKey } from '~/features/opening-blitz/lib/pgn-tree';
import type { Side } from '~/features/opening-blitz/lib/types';
import { parseJson } from '~/utils/browser-storage';

/** Player moves per game. */
export const MOVES = 5;
/** A move this close to the best (win-chance points, inclusive) is acceptable. */
export const MAX_LOSS = 5;
/** Stockfish depth for every position in a review, so moves are compared on the same budget. */
export const DEPTH = 12;

export interface Scenario {
  id: string;
  kind: 'transition' | 'declined';
  title: string;
  source: string;
  side: Side;
  /** The root position; the standard start when absent. */
  fen?: string;
  /** SAN from the root to the starting board. */
  moves: string[];
  /** A scripted first reply for the opponent, when the opponent moves first. */
  firstReply?: string;
  question: string;
  note?: string;
}

const SCOTCH_EXIT = [
  'e4',
  'e5',
  'Nf3',
  'Nc6',
  'd4',
  'exd4',
  'Bc4',
  'Bc5',
  'c3',
  'dxc3',
  'Bxf7+',
  'Kxf7',
  'Qd5+',
  'Ke8',
  'Qh5+',
  'g6',
  'Qxc5',
];

export const SCENARIOS: Scenario[] = [
  {
    // End of the White starter. 9…Nge7 10.Qxc3 ≈ +5 for White (Stockfish 19, depth 21).
    id: 'scotch-transition',
    kind: 'transition',
    title: 'Transition · Scotch Gambit',
    source: 'White starter, end of the 9.Qxc5 line',
    side: 'white',
    moves: SCOTCH_EXIT,
    firstReply: 'Nge7',
    question: 'Did you deal with the pawn on c3, keep the queen safe and get the king castled?',
    note: 'After 9…Nge7, 10.Qxc3 removes the advanced pawn; castling comes next.',
  },
  {
    // Black full book: 3…Bc5 is the book reply. Level, about 0.2 for Black.
    id: 'budapest-declined',
    kind: 'declined',
    title: 'Declined · Budapest 3.d5',
    source: 'Black full book, 1.d4 Nf6 2.c4 e5 3.d5',
    side: 'black',
    moves: ['d4', 'Nf6', 'c4', 'e5', 'd5'],
    question: 'There is no pawn to win back. Did you adapt to the closed center?',
    note: 'The book plays 3…Bc5 4.Nc3 d6: develop, then aim for …a5 or …f5.',
  },
];

export function lineEnd(id: string, name: string, side: Side, fen: string, moves: string[]): Scenario {
  return {
    id,
    kind: 'transition',
    title: `Transition · ${name}`,
    source: 'End of a line in your repertoire',
    side,
    fen: fen === DEFAULT_POSITION ? undefined : fen,
    moves,
    question: 'Did you find a plan for your least active piece?',
  };
}

interface Played {
  san: string;
  uci: string;
  /** The position the move was played from. */
  fen: string;
  by: 'player' | 'opponent';
  /** Player moves: thinking time, without engine waits. */
  ms?: number;
  /** Opponent moves: where the move came from. */
  source?: 'script' | 'retry' | 'maia';
}

type Result =
  | { kind: 'checkmate'; winner: Side }
  | { kind: 'stalemate' | 'repetition' | 'insufficient' | 'fifty-moves' }
  | { kind: 'resigned' }
  | { kind: 'complete' };

export interface Game {
  id: string;
  scenario: Scenario;
  elo: number;
  plan: string;
  /** A retry replays the previous game's replies while the board matches. */
  attempt: 'first' | 'retry';
  moves: Played[];
  result: Result | null;
  startedAt: number;
  endedAt: number | null;
}

export function newGame(scenario: Scenario, elo: number, plan: string, attempt: Game['attempt'], at: number): Game {
  const id = `${at.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return { id, scenario, elo, plan: plan.trim(), attempt, moves: [], result: null, startedAt: at, endedAt: null };
}

/** The game so far, with the opening's history for repetitions. */
export function replay(game: Pick<Game, 'scenario' | 'moves'>, upTo = game.moves.length): Chess {
  const chess = new Chess(game.scenario.fen ?? DEFAULT_POSITION);
  for (const san of game.scenario.moves) chess.move(san);
  for (const m of game.moves.slice(0, upTo)) chess.move(m.san);
  return chess;
}

export const startFen = (scenario: Scenario) => replay({ scenario, moves: [] }).fen();

export const playerMoves = (game: Game) => game.moves.filter((m) => m.by === 'player').length;

function terminal(chess: Chess): Result | null {
  if (chess.isCheckmate()) return { kind: 'checkmate', winner: chess.turn() === 'w' ? 'black' : 'white' };
  if (chess.isStalemate()) return { kind: 'stalemate' };
  if (chess.isThreefoldRepetition()) return { kind: 'repetition' };
  if (chess.isInsufficientMaterial()) return { kind: 'insufficient' };
  if (chess.isDrawByFiftyMoves()) return { kind: 'fifty-moves' };
  return null;
}

/** Who moves next, or 'over'. The game stops after the fifth player move, before another reply. */
export function next(game: Game): 'player' | 'opponent' | 'over' {
  if (game.result) return 'over';
  const turn = replay(game).turn() === 'w' ? 'white' : 'black';
  return turn === game.scenario.side ? 'player' : 'opponent';
}

/** Play a move (UCI). Returns the game unchanged if the move is illegal. */
export function addMove(game: Game, uci: string, by: Played['by'], at: number, extra: Partial<Played> = {}): Game {
  const chess = replay(game);
  const fen = chess.fen();
  let move;
  try {
    move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return game;
  }
  const moves = [...game.moves, { san: move.san, uci, fen, by, ...extra }];
  const result =
    terminal(chess) ??
    (by === 'player' && moves.filter((m) => m.by === 'player').length >= MOVES ? { kind: 'complete' as const } : null);
  return { ...game, moves, result, endedAt: result ? at : null };
}

export function resign(game: Game, at: number): Game {
  return game.result ? game : { ...game, result: { kind: 'resigned' }, endedAt: at };
}

/**
 * The opponent's move without asking Maia: the scenario's scripted first
 * reply, or on a retry the reply played before from the same board.
 */
export function knownReply(
  game: Game,
  previous: Game | null,
  scripted: boolean,
): { uci: string; source: 'script' | 'retry' } | null {
  const chess = replay(game);
  const key = positionKey(chess.fen());
  if (game.attempt === 'retry' && previous) {
    const before = previous.moves.find((m) => m.by === 'opponent' && positionKey(m.fen) === key);
    if (before) return { uci: before.uci, source: 'retry' };
  }
  if (scripted && !game.moves.length && game.scenario.firstReply) {
    const move = chess.moves({ verbose: true }).find((m) => m.san === game.scenario.firstReply);
    if (move) return { uci: move.from + move.to + (move.promotion ?? ''), source: 'script' };
  }
  return null;
}

/** Stockfish's scores for a position: centipawns for each move, from the mover's side. */
export type Scores = Map<string, number>;

export interface Grade {
  /** Index into game.moves. */
  index: number;
  by: Played['by'];
  best: string;
  bestSan: string;
  /** Win chance given up against the best move, 0–100. */
  loss: number;
  ok: boolean;
}

export interface Review {
  /** One per move; null when its position couldn't be scored. */
  grades: (Grade | null)[];
  acceptable: number;
  graded: number;
  /** From White's side; null when unknown or the game ended on the board. */
  startEval: number | null;
  endEval: number | null;
  /** The player's worst graded move, if it lost anything. */
  largest: Grade | null;
  /** Opponent moves that gave back more than MAX_LOSS. */
  gifts: Grade[];
}

const sanOf = (fen: string, uci: string) =>
  new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;

function whiteEval(fen: string, scores: Scores | null | undefined): number | null {
  if (!scores?.size) return null;
  const top = Math.max(...scores.values());
  return fen.split(' ')[1] === 'w' ? top : -top;
}

/** The best move, and the win chance `played` gives up against it (0–100). Null if it has no score. */
export function gradeMove(scores: Scores, played: string): { best: string; loss: number } | null {
  const mine = scores.get(played);
  if (mine === undefined) return null;
  let best = played;
  let bestCp = mine;
  for (const [uci, cp] of scores) {
    if (cp > bestCp) {
      best = uci;
      bestCp = cp;
    }
  }
  return { best, loss: Math.max(0, winDrop(bestCp, mine)) };
}

/**
 * Grade each move from its position's scores (`scores[i]` for game.moves[i]'s
 * position; `final` for the board after the last move). Missing scores are
 * ungraded, never a win or a loss.
 */
export function review(game: Game, scores: (Scores | null)[], final: Scores | null): Review {
  const grades = game.moves.map((m, index): Grade | null => {
    const s = scores[index];
    const g = s ? gradeMove(s, m.uci) : null;
    if (!g) return null;
    return { index, by: m.by, best: g.best, bestSan: sanOf(m.fen, g.best), loss: g.loss, ok: g.loss <= MAX_LOSS };
  });
  const mine = grades.filter((g): g is Grade => !!g && g.by === 'player');
  const largest = mine.reduce<Grade | null>((worst, g) => (g.loss > (worst?.loss ?? 0) ? g : worst), null);
  const lastFen = replay(game).fen();
  const over = game.result?.kind !== undefined && !['resigned', 'complete'].includes(game.result.kind);
  return {
    grades,
    acceptable: mine.filter((g) => g.ok).length,
    graded: mine.length,
    startEval: whiteEval(startFen(game.scenario), game.moves.length ? scores[0] : final),
    endEval: over ? null : whiteEval(lastFen, final),
    largest,
    gifts: grades.filter((g): g is Grade => !!g && g.by === 'opponent' && !g.ok),
  };
}

export function resultText(result: Result | null, side: Side): string {
  switch (result?.kind) {
    case 'checkmate':
      return result.winner === side ? 'Checkmate · you won' : 'Checkmate · Maia won';
    case 'stalemate':
      return 'Stalemate';
    case 'repetition':
      return 'Draw by repetition';
    case 'insufficient':
      return 'Draw · insufficient material';
    case 'fifty-moves':
      return 'Draw · fifty-move rule';
    case 'resigned':
      return 'Resigned';
    case 'complete':
      return `${MOVES} moves played`;
    default:
      return 'In progress';
  }
}

/** The whole game, opening included, as PGN; setup headers for a nonstandard root. */
export function toPgn(game: Game): string {
  const chess = replay(game);
  const side = game.scenario.side;
  const date = new Date(game.startedAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  chess.setHeader('Event', `Beyond the Book · ${game.scenario.title}`);
  chess.setHeader('Date', `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`);
  chess.setHeader('White', side === 'white' ? 'You' : `Maia ${game.elo}`);
  chess.setHeader('Black', side === 'black' ? 'You' : `Maia ${game.elo}`);
  const r = game.result;
  chess.setHeader(
    'Result',
    r?.kind === 'checkmate'
      ? r.winner === 'white'
        ? '1-0'
        : '0-1'
      : r && ['stalemate', 'repetition', 'insufficient', 'fifty-moves'].includes(r.kind)
        ? '1/2-1/2'
        : '*',
  );
  if (game.scenario.fen) {
    chess.setHeader('SetUp', '1');
    chess.setHeader('FEN', game.scenario.fen);
  }
  return chess.pgn();
}

// Finished games, newest first, in localStorage.
export const GAMES_KEY = 'beyondTheBook:games';
export const KEEP = 50;

export interface SavedGame {
  game: Game;
  engine: { maia: string; stockfish: string; depth: number };
  /** Missing while the review runs; null when it couldn't, or was left before it ended. */
  grades?: (Grade | null)[] | null;
}

export function parseGames(raw: string | null): SavedGame[] {
  const v = parseJson(raw);
  return Array.isArray(v) ? v.filter((g) => g && typeof g === 'object' && g.game?.id) : [];
}

export function addSaved(list: SavedGame[], entry: SavedGame): SavedGame[] {
  return [entry, ...list.filter((g) => g.game.id !== entry.game.id)].slice(0, KEEP);
}

/** No review is running any more: games still waiting for one stay ungraded. */
export const endReviews = (list: SavedGame[]): SavedGame[] =>
  list.map((g) => (g.grades === undefined ? { ...g, grades: null } : g));

/** Games that won't change again. The practice log keeps the first copy it gets, so it takes only these. */
export const settledGames = (list: SavedGame[]): SavedGame[] => list.filter((g) => g.grades !== undefined);
