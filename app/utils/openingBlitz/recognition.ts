// Recognition: pairs of similar positions where a small change decides
// whether a familiar tactic works. Spec: docs/opening-training/recognition.md.
// Every card is checked against the full 2027 books in
// tests/utils/openingBlitzRecognition.test.ts; the engine notes below were
// checked with Stockfish 19 (depth 20–25, December 2026).

import { Chess } from 'chess.js';
import { positionKey } from './pgnTree';
import type { Repertoire, Side } from './types';

export interface RecognitionCard {
  id: string;
  /** Bump when the content changes, so old answers aren't compared with new ones. */
  rev: number;
  pair: string;
  theme: string;
  side: Side;
  /** SAN from the standard start, ending with the opponent's last move. */
  route: string[];
  /** Whether the pair's tactic works on this board. */
  tactic: 'works' | 'fails';
  /** The book move(s) at the decision. The first is the reference move. */
  answer: string[];
  /** The opponent's book reply to the reference move. */
  reply: string;
  /** The book move(s) after the reply. */
  continuation: string[];
  cue: {
    correct: string;
    /** True on the other board of the pair, false here. */
    otherBoard: string;
    wrong: string;
  };
  explanation: string;
  /** The move a player who misreads the board would play, and the line that refutes it. */
  tempting?: { move: string; refutation: string[]; note: string };
}

export const THEMES: Record<string, string> = {
  'queen-check': 'Queen check on d5',
  'queen-tempo': 'Tempo on the queen',
  'fork-trick': 'Fork trick',
  'move-order': 'Move order',
};

const SCOTCH = ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Bc4', 'Bc5', 'c3'];
const SCANDI = ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3'];
const TWO_KNIGHTS = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'];

export const CARDS: RecognitionCard[] = [
  {
    // 6.Bxf7+ ≈ +0.8; 6.Qb3 ≈ 0.0.
    id: 'scotch-dxc3',
    rev: 1,
    pair: 'scotch-f7',
    theme: 'queen-check',
    side: 'white',
    route: [...SCOTCH, 'dxc3'],
    tactic: 'works',
    answer: ['Bxf7+'],
    reply: 'Kxf7',
    continuation: ['Qd5+'],
    cue: {
      correct: 'The d4 pawn has gone, so the queen can reach d5',
      otherBoard: 'The d4 pawn blocks the queen from d5',
      wrong: 'Black can castle out of check',
    },
    explanation:
      '…dxc3 took the pawn off d4. 6.Bxf7+ Kxf7 7.Qd5+ checks the king and attacks the loose bishop on c5, winning it back with an extra pawn.',
  },
  {
    // 6.e5 ≈ +0.1; 6.Bxf7+ Kxf7 ≈ −4.1.
    id: 'scotch-nf6',
    rev: 1,
    pair: 'scotch-f7',
    theme: 'queen-check',
    side: 'white',
    route: [...SCOTCH, 'Nf6'],
    tactic: 'fails',
    answer: ['e5'],
    reply: 'd5',
    continuation: ['Bb5'],
    cue: {
      correct: 'The d4 pawn blocks the queen from d5',
      otherBoard: 'The d4 pawn has gone, so the queen can reach d5',
      wrong: 'The c5 bishop is defended',
    },
    explanation:
      'Black kept the pawn on d4, so there is no Qd5+ after the sacrifice. Even with the file open, the f6 knight would take on d5. Drive the knight away with 6.e5 first.',
    tempting: {
      move: 'Bxf7+',
      refutation: ['Kxf7'],
      note: 'White has given a bishop for a pawn, and the queen still can’t reach d5.',
    },
  },
  {
    // 4.b4 Qxb4 ≈ 0.0, a gambit; 4.d4 ≈ +0.7 is the quiet choice.
    id: 'scandi-qa5',
    rev: 1,
    pair: 'scandi-b4',
    theme: 'queen-tempo',
    side: 'white',
    route: [...SCANDI, 'Qa5'],
    tactic: 'works',
    answer: ['b4'],
    reply: 'Qxb4',
    continuation: ['Rb1'],
    cue: {
      correct: 'A pawn on b4 would attack the queen',
      otherBoard: 'The queen is out of the b-pawn’s reach',
      wrong: 'Black has developed a knight',
    },
    explanation:
      '4.b4 attacks the queen. After 4…Qxb4 5.Rb1 the rook attacks it again, so White develops with tempo for the pawn. It is a gambit: about level, where 4.d4 keeps a small edge.',
  },
  {
    // 4.Nf3 ≈ +0.6; 4.b4 ≈ −0.1 and gains no time.
    id: 'scandi-qd6',
    rev: 1,
    pair: 'scandi-b4',
    theme: 'queen-tempo',
    side: 'white',
    route: [...SCANDI, 'Qd6'],
    tactic: 'fails',
    answer: ['Nf3'],
    reply: 'Nf6',
    continuation: ['d4'],
    cue: {
      correct: 'The queen is out of the b-pawn’s reach',
      otherBoard: 'A pawn on b4 would attack the queen',
      wrong: 'The c3 knight is pinned',
    },
    explanation: 'From d6 the queen is out of the pawn’s reach, so b4 only gives a pawn. Develop with 4.Nf3 and 5.d4.',
  },
  {
    // 4…Nxe4 ≈ +0.1 for Black, the best move.
    id: 'two-knights-nc3',
    rev: 1,
    pair: 'two-knights-e4',
    theme: 'fork-trick',
    side: 'black',
    route: [...TWO_KNIGHTS, 'Nc3'],
    tactic: 'works',
    answer: ['Nxe4'],
    reply: 'Nxe4',
    continuation: ['d5'],
    cue: {
      correct: 'No pawn can recapture on e4',
      otherBoard: 'The d3 pawn can recapture on e4',
      wrong: 'White has castled',
    },
    explanation:
      'Only the c3 knight can take back on e4. After 4…Nxe4 5.Nxe4 d5 the pawn forks the bishop and the knight, so Black regains the piece with a good center.',
  },
  {
    // 4…Bc5 ≈ −0.1; 4…Nxe4 5.dxe4 ≈ +6.6 for White.
    id: 'two-knights-d3',
    rev: 1,
    pair: 'two-knights-e4',
    theme: 'fork-trick',
    side: 'black',
    route: [...TWO_KNIGHTS, 'd3'],
    tactic: 'fails',
    answer: ['Bc5'],
    reply: 'O-O',
    continuation: ['d6'],
    cue: {
      correct: 'The d3 pawn can recapture on e4',
      otherBoard: 'No pawn can recapture on e4',
      wrong: 'The c4 bishop is undefended',
    },
    explanation: 'With the pawn on d3, e4 is defended by a pawn and there is no fork to follow. Develop with 4…Bc5.',
    tempting: {
      move: 'Nxe4',
      refutation: ['dxe4'],
      note: 'The pawn takes back and Black is a knight down for a pawn.',
    },
  },
  {
    // 2…e5 ≈ +0.8 for White, a gambit; 2…e6 ≈ +0.2.
    id: 'budapest-c4',
    rev: 1,
    pair: 'budapest-e5',
    theme: 'move-order',
    side: 'black',
    route: ['d4', 'Nf6', 'c4'],
    tactic: 'works',
    answer: ['e5'],
    reply: 'dxe5',
    continuation: ['Ng4'],
    cue: {
      correct: 'No white knight guards e5',
      otherBoard: 'The f3 knight guards e5',
      wrong: 'The d4 pawn is pinned',
    },
    explanation:
      'This is the Budapest. With no knight on f3, 3.dxe5 Ng4 attacks the pawn and Black usually wins it back. A gambit: White is slightly better, but it is playable.',
  },
  {
    // 2…g6 ≈ +0.3; 2…e5 3.dxe5 ≈ +2.7, and after 3…Ng4 4.h3 ≈ +4.9.
    id: 'budapest-nf3',
    rev: 1,
    pair: 'budapest-e5',
    theme: 'move-order',
    side: 'black',
    route: ['d4', 'Nf6', 'Nf3'],
    tactic: 'fails',
    answer: ['g6'],
    reply: 'c4',
    continuation: ['Bg7'],
    cue: {
      correct: 'The f3 knight guards e5',
      otherBoard: 'No white knight guards e5',
      wrong: 'White has played c4',
    },
    explanation: 'The knight on f3 guards e5, so the Budapest doesn’t work in this move order. Play 2…g6 and develop.',
    tempting: {
      move: 'e5',
      refutation: ['dxe5', 'Ng4', 'h3'],
      note: 'The f3 knight guards e5, so …Ng4 can’t win the pawn back and has to retreat.',
    },
  },
];

/** A seeded random source (mulberry32), so a session's order can be replayed. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export interface Board {
  fen: string;
  key: string;
  /** The last move, for the highlight. */
  last?: { from: string; to: string };
}

/** Play SAN moves from the standard start (or from a FEN). Throws on an illegal move. */
export function play(moves: string[], fen?: string): Board {
  const chess = new Chess(fen);
  let last;
  for (const san of moves) last = chess.move(san);
  return { fen: chess.fen(), key: positionKey(chess.fen()), last: last && { from: last.from, to: last.to } };
}

export const decision = (card: RecognitionCard) => play(card.route);

/** In this repertoire: its book has the reference move at the card's board. */
export function inBook(rep: Repertoire, card: RecognitionCard) {
  const node = rep.nodes[decision(card).key];
  return card.side === rep.side && !!node?.edges.some((e) => e.san === card.answer[0]);
}

export function cardsFor(rep: Repertoire, theme: string | null, extras: boolean) {
  const mine = CARDS.filter((c) => c.side === rep.side && (!theme || c.theme === theme));
  const book = mine.filter((c) => inBook(rep, c));
  return { book, extra: mine.filter((c) => !book.includes(c)), cards: extras ? mine : book };
}

/**
 * Shuffle the pairs, then play one card of each before the other card of any,
 * so the two boards of a pair are as far apart as the session allows.
 */
export function order(cards: RecognitionCard[], rng: () => number) {
  const pairs = new Map<string, RecognitionCard[]>();
  for (const c of cards) pairs.set(c.pair, [...(pairs.get(c.pair) ?? []), c]);
  const shuffled = shuffle([...pairs.values()], rng).map((p) => shuffle(p, rng));
  const out: RecognitionCard[] = [];
  for (let i = 0; i < Math.max(0, ...shuffled.map((p) => p.length)); i++) {
    for (const p of shuffled) if (p[i]) out.push(p[i]);
  }
  return out;
}

export type CueChoice = 'correct' | 'otherBoard' | 'wrong';

export function cueOrder(rng: () => number): CueChoice[] {
  return shuffle(['correct', 'otherBoard', 'wrong'], rng);
}

export interface RoundResult {
  card: string;
  rev: number;
  /** The first move: the book move, the refuted one, or something else. */
  move: 'book' | 'tempting' | 'other';
  played: string;
  /** From the board appearing to the first legal move. */
  ms: number;
  cue: CueChoice | 'unsure';
  /** 'assisted': asked after the reference move was shown. */
  continuation: 'right' | 'wrong' | 'assisted';
  continuationPlayed: string;
}

export function grade(card: RecognitionCard, san: string): RoundResult['move'] {
  if (card.answer.includes(san)) return 'book';
  return card.tempting?.move === san ? 'tempting' : 'other';
}

export function summarize(cards: RecognitionCard[], results: RoundResult[]) {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const rounds = results.map((r) => ({ r, c: byId.get(r.card)! })).filter((x) => x.c);
  const count = (f: (x: (typeof rounds)[number]) => boolean) => rounds.filter(f).length;
  const positive = rounds.filter(({ c }) => c.tactic === 'works');
  const negative = rounds.filter(({ c }) => c.tactic === 'fails' && c.tempting);
  const solved = (id: string) => rounds.some(({ r, c }) => c.id === id && r.move === 'book' && r.cue === 'correct');
  const pairs = new Map<string, string[]>();
  for (const c of cards) pairs.set(c.pair, [...(pairs.get(c.pair) ?? []), c.id]);
  const attempted = [...pairs.values()].filter((ids) => ids.some((id) => rounds.some(({ c }) => c.id === id)));
  const complete = attempted.filter((ids) => ids.every((id) => rounds.some(({ c }) => c.id === id)));
  return {
    rounds: rounds.length,
    move: count(({ r }) => r.move === 'book'),
    cue: count(({ r }) => r.cue === 'correct'),
    unsure: count(({ r }) => r.cue === 'unsure'),
    continuation: count(({ r }) => r.continuation === 'right'),
    continuationAsked: count(({ r }) => r.continuation !== 'assisted'),
    opportunities: { taken: positive.filter(({ r }) => r.move === 'book').length, of: positive.length },
    falseSacrifices: { played: negative.filter(({ r }) => r.move === 'tempting').length, of: negative.length },
    pairs: { solved: complete.filter((ids) => ids.every(solved)).length, of: complete.length },
    incompletePairs: attempted.length - complete.length,
  };
}
