import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  PgnError,
  START_FEN,
  buildRepertoire,
  detectSide,
  formatLine,
  parsePgn,
  positionKey,
  type ParsedPgn,
} from '~/features/openingBlitz/lib/pgnTree';
import { STARTERS } from '~/features/openingBlitz/lib/starters';

const ROOT = positionKey(START_FEN);

/** The node reached by playing `sans` from the start. */
function nodeAfter(parsed: ParsedPgn, sans: string[]) {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  return parsed.nodes[positionKey(chess.fen())];
}

function sansAt(parsed: ParsedPgn, sans: string[]): string[] {
  return nodeAfter(parsed, sans)?.edges.map((e) => e.san) ?? [];
}

describe('parsePgn', () => {
  it('keeps every variation, nested ones too', () => {
    const parsed = parsePgn('1. e4 e5 (1... c5 2. Nf3 (2. c3 d5) 2... d6) (1... e6 2. d4) 2. Nf3 *');
    expect(sansAt(parsed, [])).toEqual(['e4']);
    expect(sansAt(parsed, ['e4'])).toEqual(['e5', 'c5', 'e6']);
    expect(sansAt(parsed, ['e4', 'c5'])).toEqual(['Nf3', 'c3']);
    expect(sansAt(parsed, ['e4', 'c5', 'c3'])).toEqual(['d5']);
    expect(sansAt(parsed, ['e4', 'c5', 'Nf3'])).toEqual(['d6']);
    expect(sansAt(parsed, ['e4', 'e6'])).toEqual(['d4']);
    expect(sansAt(parsed, ['e4', 'e5'])).toEqual(['Nf3']);
  });

  it('reads comments, line comments and NAGs, and ignores embedded commands', () => {
    const parsed = parsePgn(
      ['1. e4! {Best by test [%cal Ge2e4]} e5 $2 ; a line comment', '2. Nf3 {A} 2... Nc6 3. Bb5!? *'].join('\n'),
    );
    const e4 = parsed.nodes[ROOT].edges[0];
    expect(e4).toMatchObject({ san: 'e4', nag: '!', comment: 'Best by test' });
    const e5 = nodeAfter(parsed, ['e4']).edges[0];
    expect(e5).toMatchObject({ san: 'e5', nag: '?', comment: 'a line comment' });
    expect(nodeAfter(parsed, ['e4', 'e5', 'Nf3', 'Nc6']).edges[0]).toMatchObject({ san: 'Bb5', nag: '!?' });
  });

  it('merges games and caps merged comments', () => {
    const long = 'x'.repeat(300);
    const parsed = parsePgn(
      `[Event "A"]\n\n1. e4 {${long}} e5 *\n\n[Event "B"]\n\n1. e4 c5 *\n\n[Event "C"]\n1. d4 d5 *`,
    );
    expect(parsed.games).toBe(3);
    expect(parsed.event).toBe('A');
    expect(sansAt(parsed, [])).toEqual(['e4', 'd4']);
    expect(sansAt(parsed, ['e4'])).toEqual(['e5', 'c5']);
    expect(parsed.nodes[ROOT].edges[0].comment).toHaveLength(280);
  });

  it('merges transpositions into one position', () => {
    // 1. d4 Nf6 2. c4 e6 and 1. c4 e6 2. d4 Nf6 reach the same position.
    const parsed = parsePgn('1. d4 (1. c4 e6 2. d4 Nf6 3. Nf3) 1... Nf6 2. c4 e6 3. Nc3 *');
    const viaD4 = nodeAfter(parsed, ['d4', 'Nf6', 'c4', 'e6']);
    const viaC4 = nodeAfter(parsed, ['c4', 'e6', 'd4', 'Nf6']);
    expect(viaD4).toBe(viaC4);
    expect(viaD4.edges.map((e) => e.san)).toEqual(['Nf3', 'Nc3']);
    expect(viaD4.minPly).toBe(4);
  });

  it('counts lines through each move, and survives move cycles', () => {
    const parsed = parsePgn('1. Nf3 Nf6 2. Ng1 Ng8 (2... e6) 3. Nf3 *');
    // 3. Nf3 from the start position after 2...Ng8 loops back to the position after 1. Nf3.
    const afterNf3 = nodeAfter(parsed, ['Nf3']);
    expect(afterNf3.edges.map((e) => e.san)).toEqual(['Nf6']);
    expect(parsed.nodes[ROOT].edges[0].lineCount).toBe(2);
    const rep = buildRepertoire(parsed, { name: 'loop', side: 'white', source: 'pgn' });
    expect(rep.stats.lineCount).toBe(2);
  });

  it('accepts move numbers glued to moves, zero castling and results', () => {
    const parsed = parsePgn('1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5 4.0-0 Nf6 1-0');
    expect(sansAt(parsed, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'])).toEqual(['O-O']);
  });

  it('starts from a FEN header', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const parsed = parsePgn(`[SetUp "1"]\n[FEN "${fen}"]\n\n2. Nf3 Nc6 *`);
    expect(parsed.rootKey).toBe(positionKey(fen));
    expect(parsed.nodes[parsed.rootKey].edges[0].san).toBe('Nf3');
  });

  it('reads a Lichess study orientation', () => {
    expect(parsePgn('[Orientation "black"]\n\n1. e4 c5 *').orientation).toBe('black');
  });

  it('reports the exact bad move', () => {
    expect(() => parsePgn('1. e4 e5 2. Nf3 Nf9 *')).toThrow(
      new PgnError('Line 1: "Nf9" is not a legal move after 1. e4 e5 2. Nf3.'),
    );
    expect(() => parsePgn('[Event "a"]\n\n1. e4 *\n\n[Event "b"]\n\n1. e4\ne4 *')).toThrow(
      /Game 2, line 8: "e4" is not a legal move after 1. e4\./,
    );
  });

  it('rejects broken structure and other variants', () => {
    expect(() => parsePgn('1. e4 (1. d4 d5 *')).toThrow(/never closed/);
    expect(() => parsePgn('1. e4 e5) *')).toThrow(/without a matching/);
    expect(() => parsePgn('( 1. e4 ) *')).toThrow(/before any move/);
    expect(() => parsePgn('1. e4 {unclosed')).toThrow(/never closed/);
    expect(() => parsePgn('[Variant "Chess960"]\n\n1. e4 *')).toThrow(/Only standard chess/);
    expect(() => parsePgn('[FEN "not a fen"]\n\n1. e4 *')).toThrow(/invalid or non-standard position/);
    expect(() => parsePgn('[Event "empty"]\n\n*')).toThrow(/No moves/);
    expect(() => parsePgn('')).toThrow(/No games/);
    expect(() => parsePgn('x'.repeat(5 * 1024 * 1024 + 1))).toThrow(/over 5 MB/);
  });
});

describe('detectSide', () => {
  it('takes the side with one move per position as the player', () => {
    expect(detectSide(parsePgn('1. e4 e5 (1... c5 2. Nf3) (1... e6 2. d4) 2. Nf3 Nc6 (2... d6 3. d4) 3. Bb5 *'))).toBe(
      'white',
    );
    expect(detectSide(parsePgn('1. e4 (1. d4 Nf6) (1. c4 e5) 1... c5 2. Nf3 (2. c3 d5) 2... d6 *'))).toBe('black');
  });

  it('prefers the PGN’s own orientation', () => {
    expect(detectSide(parsePgn('[Orientation "black"]\n\n1. e4 e5 (1... c5 2. Nf3) 2. Nf3 *'))).toBe('black');
  });
});

describe('2027 built-in repertoires', () => {
  it('uses separate saved copies for each book and preserves the previous edition', () => {
    const ids = STARTERS.map((s) => s.id);
    expect(new Set(ids).size).toBe(4);
    expect(ids).not.toContain('starter-white-gambits');
    expect(ids).not.toContain('starter-black-traps');
  });

  it.each(STARTERS)('parses $name as $side with one answer per decision', async (starter) => {
    const parsed = parsePgn(await starter.loadPgn());
    expect(detectSide(parsed)).toBe(starter.side);
    const rep = buildRepertoire(parsed, { name: starter.name, side: starter.side, source: 'starter' });
    const positions: Record<string, number> = {
      'starter-2027-black': 96,
      'starter-2027-white': 79,
      'starter-2027-black-full': 922,
      'starter-2027-white-full': 487,
    };
    expect(rep.stats.positionCount).toBe(positions[starter.id]);
    expect(rep.stats.lineCount).toBe(starter.lines);
    const decisions = Object.values(rep.nodes).filter((n) => n.turn === starter.side);
    expect(decisions.every((n) => n.edges.length === 1)).toBe(true);
    expect(decisions.some((n) => n.edges[0].comment?.includes('queen'))).toBe(true);
    if (starter.side === 'black') {
      expect(sansAt(parsed, ['e4'])).toEqual(['e5']);
      expect(sansAt(parsed, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'])).toEqual(['Nf6']);
      expect(sansAt(parsed, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'])).toEqual(['f5']);
      expect(sansAt(parsed, ['d4', 'Nf6', 'c4'])).toEqual(['e5']);
    } else {
      expect(sansAt(parsed, ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4'])).toEqual(['Bc4']);
      expect(sansAt(parsed, ['e4', 'c5', 'd4', 'cxd4'])).toEqual(['c3']);
    }
  });

  it('merges the Scotch Gambit transposition in the full White book', async () => {
    const book = STARTERS.find((s) => s.id === 'starter-2027-white-full')!;
    const parsed = parsePgn(await book.loadPgn());
    // 1. e4 Nc6 2. Nf3 e5 3. d4 exd4 4. Bc4 and the mainline 1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Bc4 meet.
    const viaNc6 = nodeAfter(parsed, ['e4', 'Nc6', 'Nf3', 'e5', 'd4', 'exd4', 'Bc4']);
    const mainline = nodeAfter(parsed, ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Bc4']);
    expect(viaNc6).toBe(mainline);
    expect(mainline.minPly).toBe(7);
    expect(mainline.edges.length).toBeGreaterThan(1);
  });
});

describe('formatLine', () => {
  it('numbers moves from White or Black to move', () => {
    expect(formatLine(START_FEN, ['e4', 'c5', 'Nf3'])).toBe('1. e4 c5 2. Nf3');
    expect(formatLine('8/8/8/8/8/8/8/k6K b - - 0 7', ['Kb2', 'Kg2'])).toBe('7... Kb2 8. Kg2');
    expect(formatLine(START_FEN, [])).toBe('');
  });
});

it('rejects an unmatched closing brace instead of stalling the tokenizer', () => {
  expect(() => parsePgn('1. e4\n} *')).toThrow('Line 2: unexpected }');
});
