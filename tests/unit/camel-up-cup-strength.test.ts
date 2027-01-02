import { describe, expect, it } from 'vitest';
import { Leaderboard } from '~/contracts/camel-up-cup';
import { headToHeadTable } from '~/features/camel-up-cup/lib/strength';

const bot = (name: string, elo: number) => ({
  name,
  author: null,
  builtin: false,
  elo,
  wins: 1,
  games: 4,
  winPct: 25,
  avgCoins: 20,
  maxMoveMs: 2,
});
const board = (rest: object) =>
  Leaderboard.parse({ updated: '2026-12-26T00:00:00Z', totalGames: 4, bots: [], ...rest });

describe('Leaderboard', () => {
  it('drops anything the page does not show, so it never reaches the browser', () => {
    const extra = { ...bot('A', 1500), actions: { roll: 40 }, avgMoveMs: 3, eloLow: 1490, eloHigh: 1510 };
    const parsed = board({ bots: [extra], localRun: {} });
    expect(parsed).not.toHaveProperty('localRun');
    expect(parsed.bots[0]).toEqual(bot('A', 1500));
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
