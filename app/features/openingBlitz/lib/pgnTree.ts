// PGN (with nested variations) to a repertoire graph.
//
// chess.js's loadPgn() keeps only the mainline and drops every (...) variation,
// which is most of a repertoire. So this tokenizes the PGN itself, walks the
// variations recursively, and uses chess.js only to check and apply each SAN
// move. Positions are keyed by the first four FEN fields, so lines that
// transpose into each other share their continuation.

import { Chess } from 'chess.js';
import type { PositionKey, Repertoire, RepertoireEdge, RepertoireNode, RepertoireSource, Side } from './types';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** The largest PGN an import accepts. */
export const MAX_PGN_BYTES = 5 * 1024 * 1024;
const COMMENT_CAP = 280;

const NAG_SYMBOLS: Record<string, string> = { '1': '!', '2': '?', '3': '!!', '4': '??', '5': '!?', '6': '?!' };
const RESULTS = new Set(['1-0', '0-1', '1/2-1/2', '*']);

/** A problem with the PGN, worded for the person importing it. */
export class PgnError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PgnError';
  }
}

export function positionKey(fen: string): PositionKey {
  return fen.split(' ').slice(0, 4).join(' ');
}

function turnOf(fen: string): Side {
  return fen.split(' ')[1] === 'b' ? 'black' : 'white';
}

/** "1. e4 c5 2. Nf3", or "3... Nf6 4. Bg5" for a line starting with Black to move. */
export function formatLine(startFen: string, sans: string[]): string {
  const [, turn, , , , full] = startFen.split(' ');
  let move = Number(full) || 1;
  let white = turn !== 'b';
  const parts: string[] = [];
  sans.forEach((san, i) => {
    if (white) parts.push(`${move}. ${san}`);
    else parts.push(i === 0 ? `${move}... ${san}` : san);
    if (!white) move++;
    white = !white;
  });
  return parts.join(' ');
}

type Token =
  | { kind: 'header'; name: string; value: string; line: number }
  | { kind: 'comment'; text: string; line: number }
  | { kind: 'nag'; symbol: string; line: number }
  | { kind: 'open'; line: number }
  | { kind: 'close'; line: number }
  | { kind: 'result'; line: number }
  | { kind: 'move'; san: string; nag?: string; line: number };

const WORD_END = /[\s(){};[]/;

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  const n = text.length;

  while (i < n) {
    const c = text[i];
    if (c === '\n') {
      line++;
      i++;
    } else if (/\s/.test(c)) {
      i++;
    } else if (c === '%' && (i === 0 || text[i - 1] === '\n')) {
      // An escaped line: ignored.
      while (i < n && text[i] !== '\n') i++;
    } else if (c === '[') {
      const m = /^\[\s*([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\s*\]/.exec(text.slice(i, i + 4096));
      if (!m) throw new PgnError(`Line ${line}: unreadable header.`);
      tokens.push({ kind: 'header', name: m[1], value: m[2].replace(/\\(.)/g, '$1'), line });
      i += m[0].length;
    } else if (c === '{') {
      const end = text.indexOf('}', i + 1);
      if (end === -1) throw new PgnError(`Line ${line}: a { comment is never closed.`);
      const body = text.slice(i + 1, end);
      // Drop [%cal …], [%clk …] and other embedded commands.
      const clean = body
        .replace(/\[%[^\]]*\]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (clean) tokens.push({ kind: 'comment', text: clean, line });
      line += body.split('\n').length - 1;
      i = end + 1;
    } else if (c === ';') {
      const end = text.indexOf('\n', i);
      const body = text.slice(i + 1, end === -1 ? n : end).trim();
      if (body) tokens.push({ kind: 'comment', text: body, line });
      i = end === -1 ? n : end;
    } else if (c === '(') {
      tokens.push({ kind: 'open', line });
      i++;
    } else if (c === ')') {
      tokens.push({ kind: 'close', line });
      i++;
    } else {
      let j = i;
      while (j < n && !WORD_END.test(text[j])) j++;
      if (j === i) throw new PgnError(`Line ${line}: unexpected ${c}.`);
      pushWord(tokens, text.slice(i, j), line);
      i = j;
    }
  }
  return tokens;
}

function pushWord(tokens: Token[], raw: string, line: number) {
  if (RESULTS.has(raw)) {
    tokens.push({ kind: 'result', line });
    return;
  }
  if (/^\$\d+$/.test(raw)) {
    const symbol = NAG_SYMBOLS[raw.slice(1)];
    if (symbol) tokens.push({ kind: 'nag', symbol, line });
    return;
  }
  // "12." "12..." or "12.Nf3"
  let word = raw.replace(/^\d+\.+/, '');
  if (!word) return;
  if (/^[!?]+$/.test(word)) {
    tokens.push({ kind: 'nag', symbol: word, line });
    return;
  }
  const nag = /[!?]+$/.exec(word)?.[0];
  if (nag) word = word.slice(0, -nag.length);
  word = word
    .replace(/e\.p\.$/, '')
    .replace(/^0-0-0/, 'O-O-O')
    .replace(/^0-0/, 'O-O');
  if (!word) return;
  tokens.push({ kind: 'move', san: word, nag, line });
}

interface MutableNode {
  key: PositionKey;
  fen: string;
  edges: RepertoireEdge[];
}

export interface ParsedPgn {
  rootKey: PositionKey;
  nodes: Record<PositionKey, RepertoireNode>;
  games: number;
  /** The side a Lichess study was set up to be played from, if it says. */
  orientation?: Side;
  /** The first game's Event header. */
  event?: string;
}

class Parser {
  private i = 0;
  private game = 0;
  readonly nodes = new Map<PositionKey, MutableNode>();
  private moves = new Map<string, { uci: string; san: string; fen: string }>();

  constructor(private tokens: Token[]) {}

  private node(fen: string): MutableNode {
    const key = positionKey(fen);
    let node = this.nodes.get(key);
    if (!node) {
      node = { key, fen, edges: [] };
      this.nodes.set(key, node);
    }
    return node;
  }

  /** Read headers then moves, one game at a time. Returns each game's start FEN and headers. */
  parse(): { starts: string[]; headers: Record<string, string>[] } {
    const starts: string[] = [];
    const headers: Record<string, string>[] = [];
    while (this.i < this.tokens.length) {
      const tags: Record<string, string> = {};
      let t = this.tokens[this.i];
      while (t?.kind === 'header') {
        tags[t.name] = t.value;
        t = this.tokens[++this.i];
      }
      if (!t) break;
      this.game++;
      const start = this.startFen(tags);
      starts.push(start);
      headers.push(tags);
      this.node(start);
      this.line(start, [], start, false);
      if (this.tokens[this.i]?.kind === 'result') this.i++;
    }
    return { starts, headers };
  }

  private where(line: number): string {
    return this.game > 1 ? `Game ${this.game}, line ${line}` : `Line ${line}`;
  }

  private startFen(tags: Record<string, string>): string {
    const variant = tags.Variant;
    if (variant && !/^(standard|from position)$/i.test(variant)) {
      throw new PgnError(`Game ${this.game} is ${variant}. Only standard chess is supported.`);
    }
    if (!tags.FEN) return START_FEN;
    try {
      return new Chess(tags.FEN).fen();
    } catch {
      throw new PgnError(`Game ${this.game} starts from an invalid or non-standard position: ${tags.FEN}`);
    }
  }

  /**
   * One sequence of moves from `board`, with its variations, up to a `)` (when
   * `nested`) or the end of the game. `sans` is the line so far, for errors.
   */
  private line(startFen: string, sans: string[], lineStart: string, nested: boolean) {
    let fen = startFen;
    /** The position before the last move: where a variation starting here branches off. */
    let before: { fen: string; sans: string[] } | null = null;
    let last: RepertoireEdge | null = null;
    let pending: string[] = [];
    const played = [...sans];

    while (this.i < this.tokens.length) {
      const t = this.tokens[this.i];
      if (t.kind === 'header' || t.kind === 'result') {
        if (nested) throw new PgnError(`${this.where(t.line)}: a ( variation is never closed.`);
        return;
      }
      this.i++;
      if (t.kind === 'close') {
        if (!nested) throw new PgnError(`${this.where(t.line)}: ) without a matching (.`);
        return;
      }
      if (t.kind === 'open') {
        if (!before) throw new PgnError(`${this.where(t.line)}: a variation comes before any move.`);
        this.line(before.fen, before.sans, lineStart, true);
      } else if (t.kind === 'comment') {
        if (last) last.comment = mergeComment(last.comment, t.text);
        else pending.push(t.text);
      } else if (t.kind === 'nag') {
        if (last && !last.nag) last.nag = t.symbol;
      } else {
        const move = this.apply(fen, t.san);
        if (!move) {
          const after = played.length ? ` after ${formatLine(lineStart, played)}` : ' at the start';
          throw new PgnError(`${this.where(t.line)}: "${t.san}" is not a legal move${after}.`);
        }
        before = { fen, sans: [...played] };
        played.push(move.san);
        last = this.edge(fen, move.uci, move.san, move.fen);
        fen = move.fen;
        if (t.nag && !last.nag) last.nag = t.nag;
        for (const text of pending) last.comment = mergeComment(last.comment, text);
        pending = [];
      }
    }
    if (nested) throw new PgnError('A ( variation is never closed.');
  }

  /**
   * `san` played in `fen`, or null if it isn't legal there. chess.js takes
   * ~50 µs a move, so a move already seen from the same position (every
   * chapter of a study replaying 1. e4 e5 2. Nf3) comes from a cache.
   */
  private apply(fen: string, san: string): { uci: string; san: string; fen: string } | null {
    const cacheKey = `${positionKey(fen)}|${san}`;
    const cached = this.moves.get(cacheKey);
    if (cached) return cached;
    try {
      const board = new Chess(fen);
      const m = board.move(san);
      const result = { uci: m.from + m.to + (m.promotion ?? ''), san: m.san, fen: board.fen() };
      this.moves.set(cacheKey, result);
      return result;
    } catch {
      return null;
    }
  }

  private edge(fromFen: string, uci: string, san: string, toFen: string): RepertoireEdge {
    const from = this.node(fromFen);
    const to = this.node(toFen);
    let edge = from.edges.find((e) => e.uci === uci);
    if (!edge) {
      edge = { uci, san, nextKey: to.key, lineCount: 0 };
      from.edges.push(edge);
    }
    return edge;
  }
}

function mergeComment(existing: string | undefined, text: string): string {
  if (!existing) return cap(text);
  if (existing.includes(text)) return existing;
  return cap(`${existing} ${text}`);
}

function cap(text: string): string {
  return text.length > COMMENT_CAP ? `${text.slice(0, COMMENT_CAP - 1)}…` : text;
}

/** Shortest ply from the root to every reachable position. Unreachable ones are left out. */
function minPlies(nodes: Map<PositionKey, MutableNode>, rootKey: PositionKey): Map<PositionKey, number> {
  const plies = new Map([[rootKey, 0]]);
  const queue = [rootKey];
  for (let q = 0; q < queue.length; q++) {
    const key = queue[q];
    const ply = plies.get(key)!;
    for (const e of nodes.get(key)?.edges ?? []) {
      if (plies.has(e.nextKey)) continue;
      plies.set(e.nextKey, ply + 1);
      queue.push(e.nextKey);
    }
  }
  return plies;
}

/**
 * Fill in each edge's lineCount: leaf positions reachable through it. A move
 * that loops back onto the current path counts as one line ending there, which
 * is where the drill stops too.
 */
function countLines(nodes: Record<PositionKey, RepertoireNode>, rootKey: PositionKey): number {
  const memo = new Map<PositionKey, number>();
  const onPath = new Set<PositionKey>();
  const lines = (key: PositionKey): number => {
    const known = memo.get(key);
    if (known !== undefined) return known;
    const node = nodes[key];
    if (!node || node.edges.length === 0) return 1;
    onPath.add(key);
    let total = 0;
    for (const e of node.edges) {
      e.lineCount = onPath.has(e.nextKey) ? 1 : lines(e.nextKey);
      total += e.lineCount;
    }
    onPath.delete(key);
    memo.set(key, total);
    return total;
  };
  return lines(rootKey);
}

/** Parse a PGN of one or more games into a position graph rooted at the first game's start. */
export function parsePgn(text: string): ParsedPgn {
  if (text.length > MAX_PGN_BYTES) throw new PgnError('That PGN is over 5 MB.');
  const parser = new Parser(tokenize(text));
  const { starts, headers } = parser.parse();
  if (!starts.length) throw new PgnError('No games found in that PGN.');

  const rootKey = positionKey(starts[0]);
  const plies = minPlies(parser.nodes, rootKey);
  const nodes: Record<PositionKey, RepertoireNode> = {};
  for (const [key, ply] of plies) {
    const n = parser.nodes.get(key)!;
    nodes[key] = { key, fen: n.fen, turn: turnOf(n.fen), minPly: ply, edges: n.edges };
  }
  if (nodes[rootKey].edges.length === 0) throw new PgnError('No moves found in that PGN.');
  countLines(nodes, rootKey);

  const orientation = headers.map((h) => h.Orientation?.toLowerCase()).find((o) => o === 'white' || o === 'black');
  return {
    rootKey,
    nodes,
    games: starts.length,
    orientation: orientation as Side | undefined,
    event: headers[0]?.Event,
  };
}

/**
 * Whose repertoire this is. A Lichess study's orientation says; otherwise the
 * player's side is the one that mostly has a single move per position, and the
 * opponent's is the one that branches.
 */
export function detectSide(parsed: ParsedPgn): Side {
  if (parsed.orientation) return parsed.orientation;
  const count = { white: { moves: 0, branching: 0 }, black: { moves: 0, branching: 0 } };
  for (const node of Object.values(parsed.nodes)) {
    if (!node.edges.length) continue;
    count[node.turn].moves++;
    if (node.edges.length > 1) count[node.turn].branching++;
  }
  const ratio = (s: Side) => (count[s].moves ? count[s].branching / count[s].moves : 0);
  return ratio('black') < ratio('white') ? 'black' : 'white';
}

export function repertoireStats(nodes: Record<PositionKey, RepertoireNode>, rootKey: PositionKey, side: Side) {
  let positionCount = 0;
  let maxDepthPlies = 0;
  for (const node of Object.values(nodes)) {
    if (node.turn === side && node.edges.length) positionCount++;
    maxDepthPlies = Math.max(maxDepthPlies, node.minPly);
  }
  const lineCount = nodes[rootKey].edges.reduce((sum, e) => sum + e.lineCount, 0);
  return { positionCount, lineCount, maxDepthPlies };
}

export interface BuildOptions {
  name: string;
  side: Side;
  source: RepertoireSource;
  id?: string;
}

export function buildRepertoire(parsed: ParsedPgn, { name, side, source, id }: BuildOptions): Repertoire {
  return {
    id: id ?? newId(),
    name,
    side,
    source,
    rootKey: parsed.rootKey,
    nodes: parsed.nodes,
    stats: repertoireStats(parsed.nodes, parsed.rootKey, side),
    createdAt: Date.now(),
  };
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
