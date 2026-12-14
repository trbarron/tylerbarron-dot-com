import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { buildRepertoire, parsePgn } from '~/features/openingBlitz/lib/pgnTree';
import {
  CARDS,
  THEMES,
  cardsFor,
  cueOrder,
  decision,
  grade,
  order,
  play,
  seeded,
  summarize,
  type RecognitionCard,
  type RoundResult,
} from '~/features/openingBlitz/lib/recognition';
import { STARTERS } from '~/features/openingBlitz/lib/starters';
import type { Repertoire } from '~/features/openingBlitz/lib/types';

async function starter(id: string): Promise<Repertoire> {
  const s = STARTERS.find((x) => x.id === id)!;
  return buildRepertoire(parsePgn(await s.loadPgn()), { name: s.name, side: s.side, source: 'starter', id });
}

const edgeSans = (rep: Repertoire, key: string) => rep.nodes[key]?.edges.map((e) => e.san) ?? [];

describe('recognition content', async () => {
  const full = {
    white: await starter('starter-2027-white-full'),
    black: await starter('starter-2027-black-full'),
  };

  it.each(CARDS)('$id follows the full $side book', (card) => {
    const rep = full[card.side];
    // Every move of the route is the book's when it is the player's turn.
    const chess = new Chess();
    for (const san of card.route) {
      const key = play([], chess.fen()).key;
      if ((chess.turn() === 'w') === (card.side === 'white')) expect(edgeSans(rep, key)).toContain(san);
      expect(rep.nodes[key], `route reaches ${san}`).toBeDefined();
      chess.move(san);
    }
    const board = decision(card);
    expect(new Chess(board.fen).turn()).toBe(card.side[0]);
    for (const san of card.answer) expect(edgeSans(rep, board.key)).toContain(san);
    const afterAnswer = play([card.answer[0]], board.fen);
    expect(edgeSans(rep, afterAnswer.key)).toContain(card.reply);
    const afterReply = play([card.reply], afterAnswer.fen);
    for (const san of card.continuation) expect(edgeSans(rep, afterReply.key)).toContain(san);
  });

  it.each(CARDS.filter((c) => c.tempting))('$id: the tempting move is legal, off the book and refuted', (card) => {
    const board = decision(card);
    expect(edgeSans(full[card.side], board.key)).not.toContain(card.tempting!.move);
    expect(() => play([card.tempting!.move, ...card.tempting!.refutation], board.fen)).not.toThrow();
  });

  it('the spec’s Qd5+ refutation is not even legal on the …Nf6 board', () => {
    const card = CARDS.find((c) => c.id === 'scotch-nf6')!;
    expect(() => play(['Bxf7+', 'Kxf7', 'Qd5+'], decision(card).fen)).toThrow();
    const open = CARDS.find((c) => c.id === 'scotch-dxc3')!;
    expect(() => play(['Bxf7+', 'Kxf7', 'Qd5+'], decision(open).fen)).not.toThrow();
  });

  it('pairs two boards each, one where the tactic works and one where it fails', () => {
    const pairs = new Map<string, RecognitionCard[]>();
    for (const c of CARDS) pairs.set(c.pair, [...(pairs.get(c.pair) ?? []), c]);
    expect(pairs.size).toBe(4);
    for (const cards of pairs.values()) {
      expect(cards.map((c) => c.tactic).sort()).toEqual(['fails', 'works']);
      const [a, b] = cards;
      expect(a.side).toBe(b.side);
      expect(a.theme).toBe(b.theme);
      // The distractor true on the other board is that board's answer.
      expect(a.cue.otherBoard).toBe(b.cue.correct);
      expect(b.cue.otherBoard).toBe(a.cue.correct);
      expect(decision(a).key).not.toBe(decision(b).key);
    }
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(CARDS.length);
    for (const c of CARDS) expect(THEMES[c.theme]).toBeDefined();
  });

  it('splits across both colors', () => {
    expect(CARDS.filter((c) => c.side === 'white')).toHaveLength(4);
    expect(CARDS.filter((c) => c.side === 'black')).toHaveLength(4);
  });
});

describe('matching a repertoire', () => {
  it('marks the Scandinavian …Qd6 board as extra for the short White book', async () => {
    const rep = await starter('starter-2027-white');
    const { book, extra, cards } = cardsFor(rep, null, false);
    expect(book.map((c) => c.id).sort()).toEqual(['scandi-qa5', 'scotch-dxc3', 'scotch-nf6']);
    expect(extra.map((c) => c.id)).toEqual(['scandi-qd6']);
    expect(cards).toEqual(book);
    expect(cardsFor(rep, null, true).cards).toHaveLength(4);
    expect(cardsFor(rep, 'queen-tempo', false).cards.map((c) => c.id)).toEqual(['scandi-qa5']);
  });

  it('finds every Black card in the short Black book', async () => {
    expect(cardsFor(await starter('starter-2027-black'), null, false).book).toHaveLength(4);
  });

  it('matches nothing in an unrelated PGN', () => {
    const rep = buildRepertoire(parsePgn('1. c4 e5 2. Nc3 *'), { name: 'x', side: 'white', source: 'pgn', id: 'x' });
    const { book, extra } = cardsFor(rep, null, false);
    expect(book).toEqual([]);
    expect(extra).toHaveLength(4);
  });
});

describe('session order', () => {
  it('is the same for the same seed', () => {
    expect(order(CARDS, seeded(7)).map((c) => c.id)).toEqual(order(CARDS, seeded(7)).map((c) => c.id));
    expect(cueOrder(seeded(3))).toEqual(cueOrder(seeded(3)));
    expect(new Set(Array.from({ length: 20 }, (_, i) => cueOrder(seeded(i)).join())).size).toBeGreaterThan(1);
  });

  it('keeps at least two other positions between the boards of a pair', () => {
    for (let seed = 0; seed < 50; seed++) {
      const ids = order(
        CARDS.filter((c) => c.side === 'white').concat(CARDS.filter((c) => c.side === 'black')),
        seeded(seed),
      );
      for (const [i, c] of ids.entries()) {
        const j = ids.findIndex((d, k) => k !== i && d.pair === c.pair);
        expect(Math.abs(i - j)).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('plays a single pair back to back', () => {
    const pair = CARDS.filter((c) => c.pair === 'scotch-f7');
    expect(order(pair, seeded(1))).toHaveLength(2);
  });
});

describe('scoring', () => {
  const [dxc3, nf6] = ['scotch-dxc3', 'scotch-nf6'].map((id) => CARDS.find((c) => c.id === id)!) as RecognitionCard[];
  const round = (
    card: RecognitionCard,
    san: string,
    cue: RoundResult['cue'],
    continuation: RoundResult['continuation'] = 'right',
  ): RoundResult => ({
    card: card.id,
    rev: card.rev,
    move: grade(card, san),
    played: san,
    ms: 1000,
    cue,
    continuation,
    continuationPlayed: '',
  });

  it('an always-sacrifice player takes the opportunity, records a false sacrifice and fails the pair', () => {
    const s = summarize(CARDS, [round(dxc3, 'Bxf7+', 'correct'), round(nf6, 'Bxf7+', 'correct', 'assisted')]);
    expect(s.opportunities).toEqual({ taken: 1, of: 1 });
    expect(s.falseSacrifices).toEqual({ played: 1, of: 1 });
    expect(s.pairs).toEqual({ solved: 0, of: 1 });
    expect(s.continuationAsked).toBe(1);
  });

  it('a never-sacrifice player misses the opportunity and fails the pair', () => {
    const s = summarize(CARDS, [round(dxc3, 'O-O', 'unsure', 'assisted'), round(nf6, 'e5', 'correct')]);
    expect(s.opportunities).toEqual({ taken: 0, of: 1 });
    expect(s.falseSacrifices).toEqual({ played: 0, of: 1 });
    expect(s.pairs.solved).toBe(0);
    expect(s.unsure).toBe(1);
  });

  it('the right move with the wrong reason earns move credit only', () => {
    const s = summarize(CARDS, [round(dxc3, 'Bxf7+', 'otherBoard'), round(nf6, 'e5', 'correct')]);
    expect([s.move, s.cue]).toEqual([2, 1]);
    expect(s.pairs.solved).toBe(0);
  });

  it('solves a pair with move and cue on both boards; reports a half-done pair apart', () => {
    const budapest = CARDS.find((c) => c.id === 'budapest-c4')!;
    const s = summarize(CARDS, [
      round(dxc3, 'Bxf7+', 'correct'),
      round(nf6, 'e5', 'correct'),
      round(budapest, 'e5', 'correct'),
    ]);
    expect(s.pairs).toEqual({ solved: 1, of: 1 });
    expect(s.incompletePairs).toBe(1);
  });
});
