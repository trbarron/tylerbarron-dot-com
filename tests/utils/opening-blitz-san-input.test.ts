import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { parseSanInput } from '~/features/opening-blitz/lib/san-input';

function fenAfter(...sans: string[]): string {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  return chess.fen();
}

const START = fenAfter();
const AFTER_E4_E5 = fenAfter('e4', 'e5');

const uci = (fen: string, input: string) => {
  const r = parseSanInput(fen, input);
  return r.ok ? r.uci : r.reason;
};

describe('parseSanInput', () => {
  it('reads exact SAN', () => {
    expect(parseSanInput(START, 'e4')).toEqual({ ok: true, uci: 'e2e4', san: 'e4' });
    expect(uci(START, 'Nf3')).toBe('g1f3');
    expect(uci(AFTER_E4_E5, 'Bc4')).toBe('f1c4');
  });

  it('ignores whitespace, check marks and annotations', () => {
    const scholar = fenAfter('e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6');
    expect(parseSanInput(scholar, '  Qxf7#  ')).toEqual({ ok: true, uci: 'h5f7', san: 'Qxf7#' });
    expect(uci(scholar, 'Qxf7')).toBe('h5f7');
    expect(uci(scholar, 'Qxf7+')).toBe('h5f7');
    expect(uci(AFTER_E4_E5, 'Nf3!?')).toBe('g1f3');
  });

  it('accepts castling with zeros or lowercase letters', () => {
    const ready = fenAfter('e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5');
    for (const input of ['O-O', '0-0', 'o-o', '0-0+']) expect(uci(ready, input), input).toBe('e1g1');
    const queenside = '4k3/8/8/8/8/8/8/R3K3 w Q - 0 1';
    for (const input of ['O-O-O', '0-0-0', 'o-o-o']) expect(uci(queenside, input), input).toBe('e1c1');
  });

  it('takes a lowercase piece letter for the piece', () => {
    expect(uci(START, 'nf3')).toBe('g1f3');
    expect(uci(AFTER_E4_E5, 'qh5')).toBe('d1h5');
    expect(uci(AFTER_E4_E5, 'ke2')).toBe('e1e2');
    const rookOut = '4k3/8/8/8/8/8/8/R3K3 w - - 0 1';
    expect(uci(rookOut, 'ra8')).toBe('a1a8');
  });

  it('reads a lowercase b as a pawn when a pawn move fits, a bishop otherwise', () => {
    expect(uci(AFTER_E4_E5, 'b4')).toBe('b2b4');
    expect(uci(AFTER_E4_E5, 'bc4')).toBe('f1c4');
    const capture = fenAfter('e4', 'e5', 'Bc4', 'Nc6');
    expect(parseSanInput(capture, 'bxf7')).toEqual({ ok: true, uci: 'c4f7', san: 'Bxf7+' });
    // b2 pawn and d2 bishop can both take on c3: bxc3 is the pawn.
    const both = '4k3/8/8/8/8/2n5/1P1B4/4K3 w - - 0 1';
    expect(uci(both, 'bxc3')).toBe('b2c3');
    expect(uci(both, 'Bxc3')).toBe('d2c3');
  });

  it('reads promotions with or without the =', () => {
    const promo = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1';
    for (const input of ['e8=Q', 'e8Q', 'e8q', 'e8=q']) expect(uci(promo, input), input).toBe('e7e8q');
    expect(uci(promo, 'e8=N')).toBe('e7e8n');
  });

  it('rejects typos and illegal moves without throwing', () => {
    expect(uci(START, 'Nff3')).toBe('illegal');
    expect(uci(START, 'e9')).toBe('illegal');
    expect(uci(START, 'e5')).toBe('illegal');
    expect(uci(START, 'Ke2')).toBe('illegal');
    expect(uci(START, 'xyz')).toBe('illegal');
    expect(uci('not a fen', 'e4')).toBe('illegal');
  });

  it('does not take coordinates', () => {
    expect(uci(START, 'e2e4')).toBe('illegal');
    expect(uci(START, 'g1f3')).toBe('illegal');
  });

  it('reports empty input separately', () => {
    expect(uci(START, '')).toBe('empty');
    expect(uci(START, '   ')).toBe('empty');
    expect(uci(START, '+')).toBe('empty');
  });
});
