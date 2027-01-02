import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createActionArgs, createLoaderArgs } from '../setup';

const mocks = vi.hoisted(() => ({
  readPage: vi.fn(),
  claimUsername: vi.fn(),
  recordRun: vi.fn(),
  standings: vi.fn(),
  usernameFor: vi.fn(),
  checkRateLimit: vi.fn(),
}));
vi.mock('~/utils/redis.server', () => ({ getRedisClient: () => ({}) }));
vi.mock('~/utils/rate-limit.server', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('~/features/opening-blitz/server/leaderboard.server', async (original) => ({
  ...(await original<typeof import('~/features/opening-blitz/server/leaderboard.server')>()),
  claimUsername: mocks.claimUsername,
  recordRun: mocks.recordRun,
  standings: mocks.standings,
  usernameFor: mocks.usernameFor,
}));

vi.mock('~/features/opening-blitz/server/practice-log.server', () => ({ readPage: mocks.readPage }));
import { action as practice } from '~/routes/api/opening-blitz/practice';
import { loader as leaderboard } from '~/routes/api/opening-blitz/leaderboard';
import { action as player } from '~/routes/api/opening-blitz/player';
import { action as run } from '~/routes/api/opening-blitz/run';

const post = (path: string, body: unknown) =>
  createActionArgs(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const TOKEN = 'A'.repeat(32);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.checkRateLimit.mockResolvedValue({ allowed: true, retryAfter: 0 });
  mocks.recordRun.mockResolvedValue({});
});

describe('POST /api/opening-blitz/player', () => {
  it('claims a free username', async () => {
    mocks.claimUsername.mockResolvedValue({ username: 'ann_1', token: TOKEN });
    const res = await player(post('/api/opening-blitz/player', { username: 'ann_1', unclaimed: 'run_0123456789ab' }));
    expect(await res.json()).toEqual({ username: 'ann_1', token: TOKEN });
    expect(mocks.claimUsername).toHaveBeenCalledWith({}, 'ann_1', 'run_0123456789ab');
    // A malformed claim id is ignored rather than refused.
    await player(post('/api/opening-blitz/player', { username: 'ann_1', unclaimed: 'x' }));
    expect(mocks.claimUsername).toHaveBeenLastCalledWith({}, 'ann_1', undefined);
  });

  it('signs another browser in to a name in use, with its first spelling', async () => {
    mocks.claimUsername.mockResolvedValue({ username: 'Ann', token: TOKEN });
    const res = await player(post('/api/opening-blitz/player', { username: 'ann' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ username: 'Ann', token: TOKEN });
  });

  it('refuses a bad one before touching Redis', async () => {
    expect((await player(post('/api/opening-blitz/player', { username: 'a b' }))).status).toBe(400);
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
    expect(mocks.claimUsername).not.toHaveBeenCalled();
  });

  it('is rate limited', async () => {
    mocks.checkRateLimit.mockResolvedValue({ allowed: false, retryAfter: 3600 });
    const res = await player(post('/api/opening-blitz/player', { username: 'ann' }));
    expect(res.status).toBe(429);
    expect(mocks.claimUsername).not.toHaveBeenCalled();
  });
});

describe('POST /api/opening-blitz/run', () => {
  const good = { score: 3, correct: 3, attempts: 4 };

  it('posts an anonymous run', async () => {
    mocks.recordRun.mockResolvedValue({ unclaimed: 'id' });
    const res = await run(post('/api/opening-blitz/run', good));
    expect(await res.json()).toEqual({ unclaimed: 'id' });
    expect(mocks.recordRun).toHaveBeenCalledWith({}, null, good);
  });

  it('credits a known player', async () => {
    mocks.usernameFor.mockResolvedValue('ann');
    await run(post('/api/opening-blitz/run', { ...good, token: TOKEN }));
    expect(mocks.recordRun).toHaveBeenCalledWith({}, 'ann', good);
  });

  it('refuses an unknown or malformed token', async () => {
    mocks.usernameFor.mockResolvedValue(null);
    expect((await run(post('/api/opening-blitz/run', { ...good, token: TOKEN }))).status).toBe(401);
    expect((await run(post('/api/opening-blitz/run', { ...good, token: 'short' }))).status).toBe(401);
    expect(mocks.recordRun).not.toHaveBeenCalled();
  });

  it('refuses an impossible run', async () => {
    expect((await run(post('/api/opening-blitz/run', { score: 999, correct: 3, attempts: 4 }))).status).toBe(400);
    expect(mocks.recordRun).not.toHaveBeenCalled();
  });
});

describe('GET /api/opening-blitz/leaderboard', () => {
  it('returns the standings uncached, with the named player’s row', async () => {
    mocks.standings.mockResolvedValue({ total: 1, runs: 1, players: 0, top: [], you: null });
    const res = await leaderboard(createLoaderArgs('/api/opening-blitz/leaderboard?username=ann'));
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(mocks.standings).toHaveBeenCalledWith({}, 'ann');
    await leaderboard(createLoaderArgs('/api/opening-blitz/leaderboard?username=not%20valid'));
    expect(mocks.standings).toHaveBeenLastCalledWith({}, null);
  });
});

describe('POST /api/opening-blitz/practice', () => {
  const read = () =>
    practice(
      post('/api/opening-blitz/practice', {
        token: TOKEN,
        action: 'read',
        username: 'someone_else',
        after: 'answer-last',
      }),
    );
  it('uses the name attached to this token for every page', async () => {
    mocks.usernameFor.mockResolvedValue('Sly');
    mocks.readPage.mockResolvedValue({ rows: [] });
    const res = await read();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(mocks.readPage).toHaveBeenCalledWith('sly', 'answer-last');
  });
  it('rejects unknown players and throttles requests before reading logs', async () => {
    expect((await read()).status).toBe(401);
    mocks.checkRateLimit.mockResolvedValue({ allowed: false });
    expect((await read()).status).toBe(429);
    expect(mocks.readPage).not.toHaveBeenCalled();
  });
});
