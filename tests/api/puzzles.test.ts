import { createLoaderArgs } from '../setup';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { loader } from '~/routes/api/chesser-guesser/puzzles';

import type { DailyPuzzleSet } from '~/features/chesser-guesser/lib/types';

const mockRedis = {
  get: vi.fn(),
  set: vi.fn(),
};

vi.mock('~/utils/redis.server', () => ({
  getRedisClient: () => mockRedis,
}));

global.fetch = vi.fn();

const position = (fen = 'test', evaluation = '100') => ({
  ok: true,
  json: async () => ({ body: JSON.stringify({ fen, eval: evaluation }) }),
});

describe('Daily Puzzles API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRedis.get.mockReset();
    mockRedis.set.mockReset().mockResolvedValue('OK');
    (global.fetch as any).mockReset().mockImplementation(async () => position());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('GET /api/chesser-guesser/puzzles', () => {
    it('should return cached puzzles if available', async () => {
      const cachedPuzzles: DailyPuzzleSet = {
        date: '2024-01-15',
        puzzles: [
          { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', eval: 100 },
          { fen: 'r1bqkbnr/pppppppp/2n5/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 1 2', eval: -50 },
          { fen: '8/8/8/4k3/8/8/4K3/8 w - - 0 1', eval: 0 },
          { fen: '8/8/8/8/8/4k3/8/4K3 w - - 0 1', eval: 300 },
        ],
        seed: 20240115,
      };

      mockRedis.get.mockResolvedValue(JSON.stringify(cachedPuzzles));

      const response = await loader(createLoaderArgs('/api/chesser-guesser/puzzles?date=2024-01-15'));

      expect(mockRedis.get).toHaveBeenCalledWith('chesserGuesser:dailyPuzzles:2024-01-15');
      expect(response.status).toBe(200);
    });

    it('should generate and cache new puzzles if not cached', async () => {
      mockRedis.get.mockResolvedValue(null);

      const mockPuzzleResponse = {
        ok: true,
        json: async () => ({
          body: JSON.stringify({
            fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
            eval: '100',
          }),
        }),
      };

      (global.fetch as any).mockResolvedValue(mockPuzzleResponse);

      const response = await loader(createLoaderArgs('/api/chesser-guesser/puzzles?date=2024-01-15'));

      expect(response.status).toBe(200);
      expect(mockRedis.set).toHaveBeenCalledWith(
        'chesserGuesser:dailyPuzzles:2024-01-15',
        expect.any(String),
        'EX',
        7 * 24 * 60 * 60,
        'NX',
      );
    });

    it('should reject invalid date format', async () => {
      const response = await loader(createLoaderArgs('/api/chesser-guesser/puzzles?date=2024/01/15'));

      expect(response.status).toBe(400);
      const body = await response.json();
      expect(body.error).toContain('Invalid date format');
    });

    it("should use today's date if no date parameter provided", async () => {
      const expectedDate = new Date().toISOString().slice(0, 10);

      mockRedis.get.mockResolvedValue(null);

      await loader(createLoaderArgs('/api/chesser-guesser/puzzles'));

      expect(mockRedis.get).toHaveBeenCalledWith(`chesserGuesser:dailyPuzzles:${expectedDate}`);
    });

    it('should return exactly 4 puzzles', async () => {
      const cachedPuzzles: DailyPuzzleSet = {
        date: '2024-01-15',
        puzzles: [
          { fen: 'fen1', eval: 100 },
          { fen: 'fen2', eval: -50 },
          { fen: 'fen3', eval: 0 },
          { fen: 'fen4', eval: 300 },
        ],
        seed: 20240115,
      };

      mockRedis.get.mockResolvedValue(JSON.stringify(cachedPuzzles));

      const response = await loader(createLoaderArgs('/api/chesser-guesser/puzzles?date=2024-01-15'));
      const data = await response.json();

      expect(data.puzzles).toHaveLength(4);
    });

    it('should set proper cache headers', async () => {
      mockRedis.get.mockResolvedValue(
        JSON.stringify({
          date: '2024-01-15',
          // A day always has four: a cached set with fewer doesn't fit the contract.
          puzzles: Array.from({ length: 4 }, () => ({ fen: '8/8/8/8/8/8/8/K6k w - - 0 1', eval: 0 })),
          seed: 12345,
        }),
      );

      const response = await loader(createLoaderArgs('/api/chesser-guesser/puzzles?date=2024-01-15'));

      expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');
    });

    it('fails, and keeps nothing, when the puzzle service is down', async () => {
      mockRedis.get.mockResolvedValue(null);
      (global.fetch as any).mockRejectedValue(new Error('Network error'));

      const response = await loader(createLoaderArgs('/api/chesser-guesser/puzzles?date=2024-01-15'));

      expect(response.status).toBe(500);
      expect(mockRedis.set).not.toHaveBeenCalled();
    });

    it('fails, and keeps nothing, when one puzzle never arrives', async () => {
      mockRedis.get.mockResolvedValue(null);
      let calls = 0;
      (global.fetch as any).mockImplementation(async () => {
        // Only three calls ever answer, and a day needs four puzzles.
        if (++calls <= 3) return position();
        throw new Error('Network error');
      });

      const response = await loader(createLoaderArgs('/api/chesser-guesser/puzzles?date=2024-01-15'));

      expect(response.status).toBe(500);
      expect(mockRedis.set).not.toHaveBeenCalled();
    });

    it('deals the stored set when another request stored one first', async () => {
      const first: DailyPuzzleSet = {
        date: '2024-01-15',
        puzzles: Array.from({ length: 4 }, () => ({ fen: 'first', eval: 50 })),
        seed: 20240115,
      };
      mockRedis.get.mockResolvedValueOnce(null).mockResolvedValueOnce(JSON.stringify(first));
      mockRedis.set.mockResolvedValue(null);

      const response = await loader(createLoaderArgs('/api/chesser-guesser/puzzles?date=2024-01-15'));

      expect(await response.json()).toEqual(first);
    });

    it('should generate same puzzles for same date (determinism)', async () => {
      mockRedis.get.mockResolvedValue(null);

      const mockPuzzles = [
        { fen: 'fen1', eval: '100' },
        { fen: 'fen2', eval: '-50' },
        { fen: 'fen3', eval: '0' },
        { fen: 'fen4', eval: '300' },
      ];

      let callIndex = 0;
      (global.fetch as any).mockImplementation(() =>
        Promise.resolve({
          ok: true,
          json: async () => ({
            body: JSON.stringify(mockPuzzles[callIndex++ % 4]),
          }),
        }),
      );

      // First call
      const response1 = await loader(createLoaderArgs('/api/chesser-guesser/puzzles?date=2024-01-15'));
      const data1 = await response1.json();

      // Reset and call again
      callIndex = 0;
      mockRedis.get.mockResolvedValue(null);

      const response2 = await loader(createLoaderArgs('/api/chesser-guesser/puzzles?date=2024-01-15'));
      const data2 = await response2.json();

      expect(data1.seed).toBe(data2.seed);
    });
  });

  describe('Puzzle Caching with TTL', () => {
    it('should cache puzzles with 7-day TTL', async () => {
      mockRedis.get.mockResolvedValue(null);

      (global.fetch as any).mockResolvedValue({
        ok: true,
        json: async () => ({
          body: JSON.stringify({ fen: 'test', eval: '0' }),
        }),
      });

      await loader(createLoaderArgs('/api/chesser-guesser/puzzles?date=2024-01-15'));

      const TTL_7_DAYS = 7 * 24 * 60 * 60;
      expect(mockRedis.set).toHaveBeenCalledWith(expect.any(String), expect.any(String), 'EX', TTL_7_DAYS, 'NX');
    });

    it('should return different puzzles for different dates', async () => {
      mockRedis.get.mockResolvedValue(null);

      const response1 = await loader(createLoaderArgs('/api/chesser-guesser/puzzles?date=2024-01-15'));
      const response2 = await loader(createLoaderArgs('/api/chesser-guesser/puzzles?date=2024-01-16'));

      const data1 = await response1.json();
      const data2 = await response2.json();

      expect(data1.date).toBe('2024-01-15');
      expect(data2.date).toBe('2024-01-16');
      expect(data1.seed).not.toBe(data2.seed);
    });
  });

  describe('Puzzle Fetching from Lambda', () => {
    it('should fetch puzzles from the correct Lambda endpoint', async () => {
      mockRedis.get.mockResolvedValue(null);

      (global.fetch as any).mockResolvedValue({
        ok: true,
        json: async () => ({
          body: JSON.stringify({ fen: 'test', eval: '100' }),
        }),
      });

      await loader(createLoaderArgs('/api/chesser-guesser/puzzles?date=2024-01-15'));

      expect(global.fetch).toHaveBeenCalledWith(
        'https://f73vgbj1jk.execute-api.us-west-2.amazonaws.com/prod/chesserGuesser',
        expect.objectContaining({ signal: expect.anything() }),
      );
      expect(global.fetch).toHaveBeenCalledTimes(4); // 4 puzzles
    });

    it('retries a puzzle that fails once', async () => {
      mockRedis.get.mockResolvedValue(null);
      (global.fetch as any).mockRejectedValueOnce(new Error('Network error'));

      const response = await loader(createLoaderArgs('/api/chesser-guesser/puzzles?date=2024-01-15'));

      expect(response.status).toBe(200);
      expect((await response.json()).puzzles).toHaveLength(4);
      expect(global.fetch).toHaveBeenCalledTimes(5);
    });
  });
});
