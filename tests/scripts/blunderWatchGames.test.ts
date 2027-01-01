import { describe, expect, it, vi } from 'vitest';
import { DAYS, checkGames } from '../../scripts/check-blunder-watch-games.mjs';

const now = Date.UTC(2027, 0, 4, 10, 41);
const day = (date: string) => Date.parse(`${date}T00:00:00Z`);
const game = (expiresAt?: number | null) => Response.json({ expiresAt });

const dateOf = (url: URL | RequestInfo) => new URL(String(url)).searchParams.get('date')!;

/** Answers each date with `answer`, which gets the date. */
const check = (answer: (date: string) => Response) => {
  const fetchImpl = vi.fn<typeof fetch>(async (url) => answer(dateOf(url)));
  return { fetchImpl, result: checkGames({ now, fetchImpl, delay: async () => {} }) };
};

describe('Blunder Watch games left', () => {
  it('passes when today and the 13 days after it have games', async () => {
    const { fetchImpl, result } = check(() => game(null));
    await result;
    const dates = fetchImpl.mock.calls.map(([url]) => dateOf(url));
    expect(dates).toHaveLength(DAYS);
    expect([dates[0], dates.at(-1)]).toEqual(['2027-01-04', '2027-01-17']);
  });

  it('counts the days before the first one without a game', async () => {
    const { result } = check((date) =>
      ['2027-01-09', '2027-01-12'].includes(date) ? new Response('{}', { status: 404 }) : game(null),
    );
    await expect(result).rejects.toThrow('5 days of games left, counting today: 2027-01-09 has no game');
  });

  it('counts a scheduled game that expires before its day ends as missing', async () => {
    const { result } = check(() => game(day('2027-01-07') + 1000));
    await expect(result).rejects.toThrow('3 days of games left, counting today: 2027-01-07’s game expires');
  });

  it('accepts a game that lasts exactly until its day ends', async () => {
    await check((date) => game(day(date) + 24 * 60 * 60 * 1000)).result;
  });

  it('retries a failed request, then says it couldn’t check', async () => {
    let failures = 2;
    await check(() => (failures-- > 0 ? new Response('', { status: 500 }) : game(null))).result;
    await expect(check(() => new Response('', { status: 500 })).result).rejects.toThrow('Couldn’t check');
  });

  it('doesn’t pass a site that leaves the expiry out', async () => {
    await expect(check(() => game()).result).rejects.toThrow('no expiresAt');
  });
});
