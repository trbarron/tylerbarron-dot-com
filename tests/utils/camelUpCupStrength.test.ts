import { describe, expect, it } from 'vitest';
import { Leaderboard } from '~/contracts/camelUpCup';
import { headToHeadTable, ratingRanges } from '~/utils/camelUpCup/strength';

const bot = (name: string, elo: number | null, half?: number) => ({
  name,
  author: null,
  builtin: false,
  elo,
  ...(elo != null && half != null && { eloLow: elo - half, eloHigh: elo + half }),
  wins: 1,
  games: 4,
  winPct: 25,
  avgCoins: 20,
  avgMoveMs: 1,
  maxMoveMs: 2,
  actions: {},
});
const board = (rest: object) =>
  Leaderboard.parse({ updated: '2026-12-26T00:00:00Z', totalGames: 4, bots: [], ...rest });

describe('ratingRanges', () => {
  it('is null for a board published before ranges were recorded', () => {
    expect(ratingRanges(board({ bots: [bot('A', 1500), bot('B', 1400)] }))).toBeNull();
  });

  it('puts the best bot first, skips bots without a range, and fits every range on the axis', () => {
    const ranges = ratingRanges(board({ bots: [bot('Low', 1318, 20), bot('New', null), bot('High', 1604, 5)] }));
    expect(ranges?.bots.map((b) => b.name)).toEqual(['High', 'Low']);
    expect(ranges).toMatchObject({ min: 1250, max: 1650 });
    expect(ranges!.ticks[0]).toBe(1250);
    expect(ranges!.ticks.length).toBeLessThanOrEqual(7);
    expect(ranges!.ticks.at(-1)).toBeLessThanOrEqual(1650);
  });

  it('still has an axis when every range is the same point', () => {
    const ranges = ratingRanges(board({ bots: [bot('A', 1500, 0), bot('B', 1500, 0)] }));
    expect(ranges!.max).toBeGreaterThan(ranges!.min);
  });
});

describe('headToHeadTable', () => {
  const bots = [bot('Weak', 1400), bot('Strong', 1600), bot('Unmet', 1500)];

  it('is null without pairs, or when the pairs are for bots not on the board', () => {
    expect(headToHeadTable(board({ bots }))).toBeNull();
    expect(
      headToHeadTable(board({ bots, headToHead: [{ bot: 'X', opponent: 'Y', games: 9, aheadPct: 50 }] })),
    ).toBeNull();
  });

  it('shows each pair both ways round, best bot first, leaving out bots with no pairs', () => {
    const table = headToHeadTable(
      board({ bots, headToHead: [{ bot: 'Weak', opponent: 'Strong', games: 200, aheadPct: 30 }] }),
    );
    expect(table).toEqual({
      names: ['Strong', 'Weak'],
      cells: [
        [null, { pct: 70, games: 200 }],
        [{ pct: 30, games: 200 }, null],
      ],
    });
  });

  it('leaves a gap for a pair without a result', () => {
    const pair = (a: string, b: string) => ({ bot: a, opponent: b, games: 200, aheadPct: 60 });
    const table = headToHeadTable(board({ bots, headToHead: [pair('Strong', 'Weak'), pair('Strong', 'Unmet')] }));
    expect(table!.names).toEqual(['Strong', 'Unmet', 'Weak']);
    expect(table!.cells[1][2]).toBeNull();
  });
});
