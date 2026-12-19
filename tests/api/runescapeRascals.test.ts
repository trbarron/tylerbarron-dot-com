/**
 * Tests for the Runescape Rascals read-only API route.
 * The party's orchestrator (outside this site) writes the Redis keys; this route only reads.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { loader as snapshotLoader } from '~/routes/api/runescapeRascals/snapshot';

const mockGet = vi.fn();
const mockGetBuffer = vi.fn();
vi.mock('~/utils/redis.server', () => ({
  getRedisClient: () => ({ get: mockGet, getBuffer: mockGetBuffer }),
}));

describe('GET /api/runescapeRascals/snapshot', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns the published snapshot with a short cache', async () => {
    const sample = {
      generatedAt: 1,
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
    };
    mockGet.mockImplementation((key: string) =>
      Promise.resolve(key === 'runescapeRascals:snapshot' ? JSON.stringify(sample) : null),
    );
    const res = await snapshotLoader();
    expect(mockGet).toHaveBeenCalledWith('runescapeRascals:snapshot');
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('max-age=10');
    expect(await res.json()).toEqual({ snapshot: sample });
  });

  it('returns a null snapshot when the party has not published', async () => {
    mockGet.mockResolvedValue(null);
    const res = await snapshotLoader();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ snapshot: null });
  });

  it('returns 500 when Redis fails', async () => {
    mockGet.mockRejectedValue(new Error('down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await snapshotLoader();
    expect(res.status).toBe(500);
  });
});
