import { beforeEach, expect, it, vi } from 'vitest';
import { gzipSync } from 'node:zlib';

const redis = vi.hoisted(() => ({ get: vi.fn(), getBuffer: vi.fn() }));
vi.mock('~/utils/redis.server', () => ({ getRedisClient: () => redis }));
import { readSnapshot } from '~/features/runescape-rascals/server/snapshot.server';

beforeEach(() => vi.resetAllMocks());

const sampleSnapshot = (overrides: Record<string, unknown> = {}) => ({
  generatedAt: 123,
  uptimeMin: 10,
  partyTotal: 120,
  bots: [],
  plan: null,
  teamGoal: null,
  board: [],
  log: [],
  history: [],
  landmarks: [],
  party: { costPerHour: 0.5, cacheHitRate: 0.8, councils: 1, councilsAgreed: 1 },
  spend: { usd: 1.25, budgetUsd: 20, calls: 42, model: 'claude-sonnet' },
  ...overrides,
});

it('reads the permanent archive after all live keys expire', async () => {
  const saved = sampleSnapshot({ generatedAt: 123 });
  redis.get.mockResolvedValue(null);
  redis.getBuffer.mockResolvedValue(gzipSync(JSON.stringify(saved)));
  expect(await readSnapshot()).toEqual({ ...saved, assetBase: '/images/rascals-live' });
  expect(redis.getBuffer).toHaveBeenCalledWith('runescapeRascals:archive');
});

it('keeps an archived asset base the publisher recorded', async () => {
  const saved = sampleSnapshot({ generatedAt: 123, assetBase: '/images/elsewhere' });
  redis.get.mockResolvedValue(null);
  redis.getBuffer.mockResolvedValue(gzipSync(JSON.stringify(saved)));
  expect((await readSnapshot())?.assetBase).toBe('/images/elsewhere');
});

it('prefers a live publication over the archive', async () => {
  const live = sampleSnapshot({ generatedAt: 456 });
  redis.get.mockImplementation(async (key) => (key.endsWith(':fast') ? null : JSON.stringify(live)));
  expect(await readSnapshot()).toEqual(live);
  expect(redis.getBuffer).not.toHaveBeenCalled();
});

it('returns null when neither live nor archived data exists', async () => {
  redis.get.mockResolvedValue(null);
  redis.getBuffer.mockResolvedValue(null);
  expect(await readSnapshot()).toBeNull();
});
