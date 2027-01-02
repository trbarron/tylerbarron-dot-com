import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  MAX_LOSS,
  MOVES,
  SCENARIOS,
  addMove,
  addSaved,
  endReviews,
  knownReply,
  lineEnd,
  newGame,
  next,
  parseGames,
  settledGames,
  playerMoves,
  replay,
  resign,
  resultText,
  review,
  startFen,
  toPgn,
  type Game,
  type SavedGame,
  type Scenario,
  type Scores,
} from '~/features/beyond-the-book/lib/game';
import { buildRepertoire, parsePgn, positionKey } from '~/features/opening-blitz/lib/pgn-tree';
import { STARTERS } from '~/features/opening-blitz/lib/starters';
import { winDrop } from '~/utils/chess/win-chance';

const [transition, declined] = SCENARIOS;
const uci = (fen: string, san: string) => {
  const m = new Chess(fen).move(san);
  return m.from + m.to + (m.promotion ?? '');
};
function playSans(game: Game, sans: string[]) {
  let g = game;
  for (const san of sans) {
    const by = next(g) === 'player' ? 'player' : 'opponent';
    g = addMove(g, uci(replay(g).fen(), san), by, 1000);
  }
  return g;
}

describe('launch positions', () => {
  it('start legally, with Black to move in both', () => {
    expect(new Chess(startFen(transition)).turn()).toBe('b');
    expect(new Chess(startFen(declined)).turn()).toBe('b');
    expect(next(newGame(transition, 1500, '', 'first', 0))).toBe('opponent');
    expect(next(newGame(declined, 1500, '', 'first', 0))).toBe('player');
  });

  it('the transition starts where the short White book ends; the declined one is in the full Black book', async () => {
    const load = async (id: string) => {
      const s = STARTERS.find((x) => x.id === id)!;
      return buildRepertoire(parsePgn(await s.loadPgn()), { name: s.name, side: s.side, source: 'starter', id });
    };
    const white = await load('starter-2027-white');
    expect(white.nodes[positionKey(startFen(transition))].edges).toEqual([]);
    const black = await load('starter-2027-black-full');
    expect(black.nodes[positionKey(startFen(declined))].edges.map((e) => e.san)).toContain('Bc5');
  });
});

describe('five player moves', () => {
  it('counts five with the opponent moving first, and stops before another reply', () => {
    const g = playSans(newGame(transition, 1500, '', 'first', 0), [
      'Nge7',
      'Qxc3',
      'd5',
      'O-O',
      'dxe4',
      'Rd1',
      'Bd7',
      'Ng5',
      'h6',
      'Nxe4',
    ]);
    expect(playerMoves(g)).toBe(MOVES);
    expect(g.result).toEqual({ kind: 'complete' });
    expect(g.moves.at(-1)!.by).toBe('player');
    expect(next(g)).toBe('over');
  });

  it('counts five with the player moving first', () => {
    const g = playSans(newGame(declined, 1500, '', 'first', 0), [
      'Bc5',
      'Nc3',
      'd6',
      'e3',
      'O-O',
      'Nf3',
      'a5',
      'Be2',
      'Na6',
    ]);
    expect(g.moves.filter((m) => m.by === 'player')).toHaveLength(5);
    expect(g.result).toEqual({ kind: 'complete' });
  });

  it('rejects an illegal move and keeps the game', () => {
    const g = newGame(declined, 1500, '', 'first', 0);
    expect(addMove(g, 'e1e8', 'player', 0)).toBe(g);
  });

  it('ends on checkmate, stalemate and repetition', () => {
    const mate: Scenario = {
      ...declined,
      id: 'm',
      side: 'white',
      fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
      moves: [],
    };
    const won = addMove(newGame(mate, 1500, '', 'first', 0), 'a1a8', 'player', 5);
    expect(won.result).toEqual({ kind: 'checkmate', winner: 'white' });
    expect(resultText(won.result, 'white')).toBe('Checkmate · you won');
    expect(won.endedAt).toBe(5);

    const stale: Scenario = { ...declined, id: 's', side: 'white', fen: 'k7/8/1Q6/8/8/8/8/7K w - - 0 1', moves: [] };
    expect(addMove(newGame(stale, 1500, '', 'first', 0), 'b6c7', 'player', 0).result).toEqual({ kind: 'stalemate' });

    // The opening's own moves count toward a repetition.
    const shuffle: Scenario = {
      ...declined,
      id: 'r',
      side: 'white',
      moves: ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1'],
    };
    expect(addMove(newGame(shuffle, 1500, '', 'first', 0), 'f6g8', 'opponent', 0).result).toEqual({
      kind: 'repetition',
    });
  });

  it('plays an underpromotion', () => {
    const promo: Scenario = { ...declined, id: 'p', side: 'white', fen: '7k/P7/8/8/8/8/8/K7 w - - 0 1', moves: [] };
    const g = addMove(newGame(promo, 1500, '', 'first', 0), 'a7a8n', 'player', 0);
    expect(g.moves[0].san).toBe('a8=N');
  });

  it('resigns once', () => {
    const g = resign(newGame(declined, 1500, '', 'first', 0), 9);
    expect(g.result).toEqual({ kind: 'resigned' });
    expect(resign(g, 10)).toBe(g);
  });
});

describe('opponent replies', () => {
  it('uses the scripted first reply only when asked and only on the first move', () => {
    const g = newGame(transition, 1500, '', 'first', 0);
    expect(knownReply(g, null, true)).toEqual({ uci: 'g8e7', source: 'script' });
    expect(knownReply(g, null, false)).toBeNull();
    const later = playSans(g, ['Nge7', 'Qxc3']);
    expect(knownReply(later, null, true)).toBeNull();
  });

  it('replays the previous game’s reply on a retry while the board matches', () => {
    const before = playSans(newGame(declined, 1500, '', 'first', 0), ['Bc5', 'Nc3', 'd6', 'e3']);
    const retry = newGame(declined, 1500, '', 'retry', 1);
    const same = playSans(retry, ['Bc5']);
    expect(knownReply(same, before, false)).toEqual({ uci: uci(replay(same).fen(), 'Nc3'), source: 'retry' });
    const other = playSans(retry, ['Bb4+']);
    expect(knownReply(other, before, false)).toBeNull();
    expect(knownReply(playSans(newGame(declined, 1500, '', 'first', 2), ['Bc5']), before, false)).toBeNull();
  });
});

describe('review', () => {
  const base = playSans(newGame(declined, 1500, '', 'first', 0), ['Bc5', 'Nc3', 'd6']);
  const fens = base.moves.map((m) => m.fen);
  const map = (o: Record<string, number>): Scores => new Map(Object.entries(o));
  const at = (i: number, san: string) => uci(fens[i], san);

  it('grades only the player’s moves toward the score; a book-free good move can score', () => {
    const r = review(
      base,
      [
        map({ [at(0, 'Bc5')]: 20, [at(0, 'Bb4+')]: 25 }),
        map({ [at(1, 'Nc3')]: -500, [at(1, 'e3')]: -20 }),
        map({ [at(2, 'd6')]: -10, [at(2, 'a5')]: 0 }),
      ],
      map({ x: 30 }),
    );
    expect(r.graded).toBe(2);
    expect(r.acceptable).toBe(2);
    // Maia's 4.Nc3 gave back a lot: a gift, not the player's point.
    expect(r.gifts.map((g) => g.index)).toEqual([1]);
    expect(r.grades[0]).toMatchObject({ bestSan: 'Bb4+', ok: true });
  });

  it('accepts a loss up to five points and not beyond', () => {
    const justIn = -54; // ≈ 4.97 points below an even position
    const justOut = -55;
    expect(winDrop(0, justIn)).toBeLessThanOrEqual(MAX_LOSS);
    expect(winDrop(0, justOut)).toBeGreaterThan(MAX_LOSS);
    const grade = (cp: number) => review(base, [map({ [at(0, 'Bc5')]: cp, [at(0, 'Bb4+')]: 0 })], null).grades[0]!.ok;
    expect(grade(justIn)).toBe(true);
    expect(grade(justOut)).toBe(false);
  });

  it('keeps a big loss a miss even if Maia blunders right after', () => {
    const r = review(
      base,
      [map({ [at(0, 'Bc5')]: -300, [at(0, 'Bb4+')]: 0 }), map({ [at(1, 'Nc3')]: -600, [at(1, 'e3')]: 0 }), null],
      null,
    );
    expect(r.grades[0]!.ok).toBe(false);
    expect(r.largest!.index).toBe(0);
    expect(r.gifts).toHaveLength(1);
  });

  it('leaves a missing score ungraded', () => {
    const r = review(base, [null, null, null], null);
    expect([r.graded, r.acceptable, r.largest]).toEqual([0, 0, null]);
    expect([r.startEval, r.endEval]).toEqual([null, null]);
    expect(r.grades.every((g) => g === null)).toBe(true);
  });

  it('reports evaluations from White’s side when Black is to move', () => {
    // Black to move at the start, +25 for Black: White's view is −25.
    const r = review(base, [map({ [at(0, 'Bc5')]: 25 }), null, null], map({ x: 40 }));
    expect(r.startEval).toBe(-25);
    expect(r.endEval).toBe(40);
  });

  it('shows no end evaluation after the game ended on the board', () => {
    const mate: Scenario = {
      ...declined,
      id: 'm',
      side: 'white',
      fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
      moves: [],
    };
    const won = addMove(newGame(mate, 1500, '', 'first', 0), 'a1a8', 'player', 0);
    expect(review(won, [map({ a1a8: 1000 })], null).endEval).toBeNull();
  });
});

describe('export and storage', () => {
  it('exports a legal PGN of the whole game, with setup headers for a custom root', () => {
    const g = playSans(newGame(transition, 1700, '', 'first', Date.UTC(2027, 0, 5)), ['Nge7', 'Qxc3']);
    const pgn = toPgn(g);
    expect(pgn).toContain('[White "You"]');
    expect(pgn).toContain('[Black "Maia 1700"]');
    const back = new Chess();
    back.loadPgn(pgn);
    expect(back.fen()).toBe(replay(g).fen());

    const custom = lineEnd('x', 'Mine', 'white', '7k/8/8/8/8/8/8/K6R w - - 0 1', ['Rh2']);
    const c = playSans(newGame(custom, 1500, '', 'first', 0), ['Kg8', 'Rg2+']);
    const cp = toPgn(c);
    expect(cp).toContain('[SetUp "1"]');
    expect(cp).toContain('[FEN "7k/8/8/8/8/8/8/K6R w - - 0 1"]');
    const again = new Chess();
    again.loadPgn(cp);
    expect(again.fen()).toBe(replay(c).fen());
  });

  it('keeps the newest games, once each', () => {
    const g = (id: string) => ({
      game: { ...newGame(declined, 1500, '', 'first', 0), id },
      engine: { maia: 'm', stockfish: 's', depth: 12 },
      grades: null,
    });
    let list = addSaved([], g('a'));
    list = addSaved(list, g('b'));
    list = addSaved(list, g('a'));
    expect(list.map((x) => x.game.id)).toEqual(['a', 'b']);
    expect(parseGames(JSON.stringify(list))).toHaveLength(2);
    expect(parseGames('nope')).toEqual([]);
    expect(parseGames('[{"x":1}]')).toEqual([]);
  });

  it('keeps a game waiting for its review, and leaves it ungraded once no review is running', () => {
    const game = (id: string) => ({ ...newGame(declined, 1500, '', 'first', 0), id });
    const engine = { maia: 'm', stockfish: 's', depth: 12 };
    const graded = { game: game('a'), engine, grades: [null] };
    const failed = { game: game('b'), engine, grades: null };
    const waiting = { game: game('c'), engine };
    const list = parseGames(JSON.stringify([waiting, failed, graded].reduce(addSaved, [] as SavedGame[])));
    expect(list.map((g) => g.game.id)).toEqual(['a', 'b', 'c']);
    expect(settledGames(list)).toEqual([graded, failed]);
    expect(endReviews(list)).toEqual([graded, failed, { ...waiting, grades: null }]);
    expect(settledGames(endReviews(list))).toHaveLength(3);
  });
});
