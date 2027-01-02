import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { loadOpeningNames, nameRepertoire } from '~/features/opening-blitz/lib/opening-names';
import { buildRepertoire, parsePgn, positionKey } from '~/features/opening-blitz/lib/pgn-tree';
import { SLOW_MS, UNNAMED, gradeOf, repertoireProgress } from '~/features/opening-blitz/lib/progress';
import type { PositionKey, PositionStats } from '~/features/opening-blitz/lib/types';

const rep = buildRepertoire(parsePgn('1. e4 e5 (1... c5 2. Nf3 d6 3. d4) 2. Nf3 Nc6 3. d4 exd4 4. Bc4 *'), {
  name: 'test',
  side: 'white',
  source: 'pgn',
  id: 'r',
});

function keyAfter(...sans: string[]): PositionKey {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  return positionKey(chess.fen());
}

const stat = (seen: number, missed: number, avgMs = 1000) => ({ seen, missed, avgMs });

describe('gradeOf', () => {
  it('waits for enough answers', () => {
    expect(gradeOf({ seen: 2, missed: 0, avgMs: 500 })).toBe('new');
  });
  it('is weak under 70% right, shaky under 90% or slow, else strong', () => {
    expect(gradeOf({ seen: 10, missed: 4, avgMs: 500 })).toBe('weak');
    expect(gradeOf({ seen: 10, missed: 2, avgMs: 500 })).toBe('shaky');
    expect(gradeOf({ seen: 10, missed: 0, avgMs: SLOW_MS + 1 })).toBe('shaky');
    expect(gradeOf({ seen: 10, missed: 1, avgMs: 500 })).toBe('strong');
  });
});

describe('repertoireProgress', () => {
  it('counts every decision position, practised or not, but not the forced 1.e4', () => {
    const p = repertoireProgress(rep, {}, null);
    expect(p).toMatchObject({ positions: 5, practised: 0, seen: 0, avgMs: null, weakest: [] });
    expect(p.openings).toEqual([expect.objectContaining({ name: UNNAMED, positions: 5, grade: 'new' })]);
  });

  it('ignores stats saved for the forced first move', () => {
    const root = rep.rootKey;
    const p = repertoireProgress(rep, { [root]: { ...stat(20, 1, 400), recent: [400, 400, null, 400, 400] } }, null);
    expect(p).toMatchObject({ practised: 0, seen: 0 });
    // A book with a choice of first move keeps it as a decision.
    const both = buildRepertoire(parsePgn('1. e4 e5 *\n\n1. d4 d5 *'), {
      name: 't',
      side: 'white',
      source: 'pgn',
      id: 'b',
    });
    expect(repertoireProgress(both, {}, null).positions).toBe(1);
  });

  it('groups positions by opening family, weakest first', async () => {
    const names = nameRepertoire(rep, await loadOpeningNames());
    const stats: PositionStats = {
      [keyAfter('e4', 'c5')]: stat(6, 4),
      [keyAfter('e4', 'c5', 'Nf3', 'd6')]: stat(4, 2),
      [keyAfter('e4', 'e5', 'Nf3', 'Nc6')]: stat(10, 0, 800),
      [keyAfter('e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4')]: stat(10, 1, 900),
    };
    const p = repertoireProgress(rep, stats, names);
    expect(p.practised).toBe(4);
    expect(p.seen).toBe(30);
    expect(p.openings.map((o) => [o.name, o.grade])).toEqual([
      ['Sicilian Defense', 'weak'],
      ["King's Knight Opening", 'strong'],
      ['Scotch Game', 'strong'],
      ["King's Pawn Game", 'new'],
    ]);
    const sicilian = p.openings.find((o) => o.name === 'Sicilian Defense')!;
    expect(sicilian).toMatchObject({ eco: 'B20', positions: 2, practised: 2, seen: 10, missed: 6 });
  });

  it('lists the most-missed positions with the moves to them and the book reply', () => {
    const stats: PositionStats = {
      [keyAfter('e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4')]: stat(5, 0, SLOW_MS + 500),
      [keyAfter('e4', 'c5')]: stat(4, 3),
      [keyAfter('e4', 'e5')]: stat(4, 1),
      [keyAfter('e4', 'e5', 'Nf3', 'Nc6')]: stat(1, 1),
    };
    const p = repertoireProgress(rep, stats, null);
    expect(p.weakest.map((w) => w.line)).toEqual(['1. e4 c5', '1. e4 e5', '1. e4 e5 2. Nf3 Nc6 3. d4 exd4']);
    expect(p.weakest[0]).toMatchObject({ book: ['Nf3'], seen: 4, missed: 3 });
  });

  it('grades on recent answers, so early misses stop counting', () => {
    const recent = { seen: 12, missed: 6, avgMs: 1500, recent: [900, 900, 900, 900, 900] };
    const p = repertoireProgress(rep, { [keyAfter('e4', 'c5')]: recent, [keyAfter('e4', 'e5')]: recent }, null);
    expect(p).toMatchObject({ seen: 10, missed: 0, avgMs: 900, weakest: [] });
    expect(p.openings[0]).toMatchObject({ grade: 'strong' });
  });

  it('averages time over right answers only', () => {
    const p = repertoireProgress(
      rep,
      { [keyAfter('e4', 'c5')]: stat(4, 2, 1000), [keyAfter('e4', 'e5')]: stat(2, 0, 4000) },
      null,
    );
    expect(p.avgMs).toBe((1000 * 2 + 4000 * 2) / 4);
  });
});
