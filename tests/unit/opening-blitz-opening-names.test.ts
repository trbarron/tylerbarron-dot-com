import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { buildRepertoire, parsePgn, positionKey } from '~/features/opening-blitz/lib/pgn-tree';
import { loadOpeningNames, nameRepertoire, openingOf } from '~/features/opening-blitz/lib/opening-names';

function keyAfter(...sans: string[]) {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  return positionKey(chess.fen());
}

const rep = buildRepertoire(parsePgn('1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Bc4 Nf6 5. e5 (5. O-O) 5... d5 6. Bb5 *'), {
  name: 'test',
  side: 'white',
  source: 'pgn',
  id: 'r',
});

describe('opening names', () => {
  it('has the generated table, keyed like the repertoire', async () => {
    const table = await loadOpeningNames();
    expect(Object.keys(table).length).toBeGreaterThan(3000);
    expect(table[keyAfter('e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Bc4')]).toBe('C44 Scotch Game: Scotch Gambit');
  });

  it('names each position by its own name or the last named one before it', async () => {
    const names = nameRepertoire(rep, await loadOpeningNames());
    expect(names.get(keyAfter('e4'))?.eco).toBe('B00');
    const gambit = keyAfter('e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Bc4');
    expect(names.get(gambit)).toEqual({ eco: 'C44', name: 'Scotch Game: Scotch Gambit' });
    // Deep in the line, past the dataset: still a name, from the line's latest named position.
    const deep = keyAfter('e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Bc4', 'Nf6', 'e5', 'd5', 'Bb5');
    expect(names.get(deep)?.name).toMatch(/^Scotch Game: Scotch Gambit/);
  });

  it('takes a line’s latest named position, skipping unnamed ones', () => {
    const a = keyAfter('e4');
    const b = keyAfter('e4', 'e5');
    const names = new Map([[a, { eco: 'B00', name: "King's Pawn Game" }]]);
    expect(openingOf(names, [rep.rootKey, a, b])).toEqual({ eco: 'B00', name: "King's Pawn Game" });
    expect(openingOf(names, [rep.rootKey])).toBeNull();
  });
});
