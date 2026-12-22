/**
 * The daily puzzles turn over at midnight UTC for everyone. The page and the
 * server each work out "today" from their own clock, so both must ignore the
 * timezone the clock is set to.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTodayDateString } from '~/utils/chesserGuesser/seededRandom';
import { isRecentPuzzleDate } from '~/utils/dailySubmission';
import { loader as puzzlesLoader } from '~/routes/api/chesserGuesser/puzzles';
import { createLoaderArgs } from '../setup';

const mockRedis = { get: vi.fn(), setex: vi.fn() };
vi.mock('~/utils/redis.server', () => ({ getRedisClient: () => mockRedis }));
vi.mock('~/utils/chesserGuesser/rateLimit.server', () => ({
  rateLimitMiddleware: vi.fn().mockResolvedValue(null),
}));

// From the last place on Earth to reach a day to the first.
const ZONES = ['Pacific/Niue', 'America/Denver', 'UTC', 'Asia/Kolkata', 'Australia/Sydney', 'Pacific/Kiritimati'];
const INSTANTS = [
  '2024-01-15T00:00:00Z',
  '2024-01-15T12:00:00Z',
  '2024-01-15T23:59:59Z',
  '2023-12-31T23:59:59Z', // year end
  '2024-02-29T10:30:00Z', // leap day
  '2024-03-10T09:30:00Z', // clocks go forward in Denver
  '2024-11-03T08:30:00Z', // and back
];
const homeZone = process.env.TZ;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  if (homeZone === undefined) delete process.env.TZ;
  else process.env.TZ = homeZone;
});

describe.each(ZONES)('a player in %s', (zone) => {
  it.each(INSTANTS)('has the server’s date at %s', (instant) => {
    vi.setSystemTime(new Date(instant));
    process.env.TZ = zone;
    expect(getTodayDateString()).toBe(instant.slice(0, 10));
    expect(isRecentPuzzleDate(getTodayDateString(), instant.slice(0, 10))).toBe(true);
  });
});

it('looks up each date’s puzzles under that date', async () => {
  vi.setSystemTime(new Date('2024-01-16T00:00:01Z'));
  mockRedis.get.mockResolvedValue(null);
  await puzzlesLoader(createLoaderArgs('/api/chesserGuesser/puzzles'));
  expect(mockRedis.get).toHaveBeenLastCalledWith('chesserGuesser:dailyPuzzles:2024-01-16');
  await puzzlesLoader(createLoaderArgs('/api/chesserGuesser/puzzles?date=2024-01-15'));
  expect(mockRedis.get).toHaveBeenLastCalledWith('chesserGuesser:dailyPuzzles:2024-01-15');
});

it.each(['2024/01/15', '01-15-2024', '2024-1-15', '2024-01-5', '24-01-15', 'invalid'])(
  'refuses the date %s',
  async (date) => {
    const response = await puzzlesLoader(createLoaderArgs(`/api/chesserGuesser/puzzles?date=${date}`));
    expect(response.status).toBe(400);
  },
);
