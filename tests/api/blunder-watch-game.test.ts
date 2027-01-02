import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createLoaderArgs } from '../setup';

const redis = vi.hoisted(() => ({ get: vi.fn(), pexpiretime: vi.fn() }));
vi.mock('~/utils/redis.server', () => ({ getRedisClient: () => redis }));

import { loader } from '~/routes/api/blunder-watch/game';

const stored = {
  gameId: 'bw-7',
  date: '2027-01-04',
  whiteElo: 1500,
  blackElo: 1490,
  moves: ['e4', 'e5', 'Ke2'],
  blunderIndices: [2],
  evals: [30, 25, -60],
};
const load = () => loader(createLoaderArgs('/api/blunder-watch/game?date=2027-01-04'));

describe('GET /api/blunder-watch/game', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    redis.get.mockResolvedValue(JSON.stringify(stored));
  });

  it('says when the game expires, and keeps the answers back', async () => {
    redis.pexpiretime.mockResolvedValue(1_800_000_000_000);
    const response = await load();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ gameNumber: 7, blunderCount: 1, expiresAt: 1_800_000_000_000 });
    expect(body).not.toHaveProperty('blunderIndices');
    expect(body).not.toHaveProperty('evals');
    expect(redis.pexpiretime).toHaveBeenCalledWith('blunderWatch:game:2027-01-04');
  });

  it('has no expiry for a game Redis keeps', async () => {
    redis.pexpiretime.mockResolvedValue(-1);
    expect(await (await load()).json()).toMatchObject({ expiresAt: null });
  });

  it('answers 404 for a day without a game', async () => {
    redis.get.mockResolvedValue(null);
    redis.pexpiretime.mockResolvedValue(-2);
    expect((await load()).status).toBe(404);
  });
});
