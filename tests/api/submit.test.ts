import { createLoaderArgs, createActionArgs } from '../setup';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { action } from '~/routes/api/chesser-guesser/submit';
import { checkRateLimit } from '~/utils/rate-limit.server';

const mockRedis = {
  get: vi.fn(),
  set: vi.fn(),
  setex: vi.fn(),
  incr: vi.fn(),
  zadd: vi.fn(),
  expire: vi.fn(),
  mget: vi.fn(),
};

const mockDailyPuzzles = JSON.stringify({
  date: '2024-01-15',
  puzzles: [
    { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', eval: 120 },
    { fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', eval: 50 },
    { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', eval: -80 },
    { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', eval: 200 },
  ],
  seed: 20240115,
});

vi.mock('~/utils/redis.server', () => ({
  getRedisClient: () => mockRedis,
}));

vi.mock('~/utils/rate-limit.server', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ allowed: true, retryAfter: 0 }),
}));

describe('Submit Score API', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2024, 0, 15, 12)));
    mockRedis.incr.mockResolvedValue(1);
    vi.mocked(checkRateLimit).mockResolvedValue({ allowed: true, retryAfter: 0 });
    // Default: SET NX succeeds (no duplicate)
    mockRedis.set.mockResolvedValue('OK');
    mockRedis.mget.mockResolvedValue([null, null, null, null]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('action', () => {
    const validSubmission = {
      username: 'testuser123',
      date: '2024-01-15',
      puzzleIndex: 0,
      guess: 100,
      actualEval: 120,
    };

    const createRequestBody = (body: any, method: string = 'POST') => {
      return {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
        body: method !== 'GET' ? JSON.stringify(body) : undefined,
      };
    };

    it('should accept valid submission', async () => {
      mockRedis.get.mockResolvedValueOnce(mockDailyPuzzles);
      mockRedis.incr.mockResolvedValueOnce(1);

      mockRedis.mget.mockResolvedValueOnce([JSON.stringify({ score: 20 }), null, null, null]);

      const response = await action(
        createActionArgs('/api/chesser-guesser/submit', createRequestBody(validSubmission)),
      );

      expect(response.status).toBe(200);

      const result = await response.json();
      expect(result.score).toBeGreaterThanOrEqual(0);
      expect(result.totalScore).toBeGreaterThanOrEqual(0);
      expect(result.puzzlesCompleted).toBe(1);
    });

    it('should reject duplicate submission', async () => {
      mockRedis.get.mockResolvedValueOnce(mockDailyPuzzles);
      // SET NX returns null when the key already exists.
      mockRedis.set.mockResolvedValue(null);

      const response = await action(
        createActionArgs('/api/chesser-guesser/submit', createRequestBody(validSubmission)),
      );

      expect(response.status).toBe(409);
      const result = await response.json();
      expect(result.error).toContain('already submitted this puzzle');
    });

    it('answers a duplicate with the stored guess, not the new one, and the total so far', async () => {
      const stored = (puzzleIndex: number, guess: number, score: number) =>
        JSON.stringify({ ...validSubmission, puzzleIndex, guess, score, timestamp: Date.now() });
      mockRedis.get.mockResolvedValueOnce(mockDailyPuzzles);
      mockRedis.set.mockResolvedValue(null);
      mockRedis.mget.mockResolvedValue([stored(0, 100, 20), stored(1, 90, 40), null, null]);

      const response = await action(
        createActionArgs(
          '/api/chesser-guesser/submit',
          createRequestBody({ ...validSubmission, puzzleIndex: 1, guess: 300 }),
        ),
      );

      expect(response.status).toBe(409);
      expect((await response.json()).saved).toEqual({ guess: 90, totalScore: 60 });
    });

    it('should reject invalid username formats', async () => {
      const invalidUsernames = [
        'this_username_is_way_too_long_for_validation',
        'user@name',
        'user name',
        'user-name',
        '',
      ];

      for (const username of invalidUsernames) {
        mockRedis.get.mockClear();

        const response = await action(
          createActionArgs('/api/chesser-guesser/submit', createRequestBody({ ...validSubmission, username })),
        );

        expect(response.status).toBe(400);
        const result = await response.json();
        expect(result.error).toContain('Use 1–20 letters');
      }
    });

    it('should accept valid username formats', async () => {
      const validUsernames = ['a', 'ab', 'abc', 'user123', 'User_Name_123', 'a'.repeat(20)];

      for (const username of validUsernames) {
        mockRedis.get.mockClear();
        mockRedis.set.mockClear();
        mockRedis.mget.mockClear();
        mockRedis.set.mockResolvedValue('OK');
        mockRedis.get.mockResolvedValueOnce(mockDailyPuzzles);
        mockRedis.incr.mockResolvedValueOnce(1);
        mockRedis.mget.mockResolvedValue([null, null, null, null]);

        const response = await action(
          createActionArgs('/api/chesser-guesser/submit', createRequestBody({ ...validSubmission, username })),
        );

        expect(response.status).toBe(200);
      }
    });

    it('should reject invalid date format', async () => {
      const response = await action(
        createActionArgs('/api/chesser-guesser/submit', createRequestBody({ ...validSubmission, date: '2024/01/15' })),
      );

      expect(response.status).toBe(400);
      const result = await response.json();
      expect(result.error).toContain('Invalid date format');
    });

    it('should reject invalid puzzle index', async () => {
      const invalidIndices = [-1, 4, 10, 'invalid'];

      for (const puzzleIndex of invalidIndices) {
        const response = await action(
          createActionArgs('/api/chesser-guesser/submit', createRequestBody({ ...validSubmission, puzzleIndex })),
        );

        expect(response.status).toBe(400);
      }
    });

    it('should accept valid puzzle indices (0-3)', async () => {
      for (let i = 0; i < 4; i++) {
        mockRedis.get.mockClear();
        mockRedis.set.mockClear();
        mockRedis.mget.mockClear();
        mockRedis.set.mockResolvedValue('OK');
        mockRedis.get.mockResolvedValueOnce(mockDailyPuzzles);
        mockRedis.incr.mockResolvedValueOnce(1);
        mockRedis.mget.mockResolvedValue([null, null, null, null]);

        const response = await action(
          createActionArgs('/api/chesser-guesser/submit', createRequestBody({ ...validSubmission, puzzleIndex: i })),
        );

        expect(response.status).toBe(200);
      }
    });

    it('should calculate score correctly', async () => {
      // Eval is read from Redis (puzzle 0 is 120), not the request body.
      const testCases = [
        { guess: 120, expectedScore: 0 },
        { guess: 100, expectedScore: 20 },
        { guess: 0, expectedScore: 120 },
        { guess: -80, expectedScore: 200 },
      ];

      for (const { guess, expectedScore } of testCases) {
        mockRedis.get.mockClear();
        mockRedis.set.mockClear();
        mockRedis.mget.mockClear();
        mockRedis.set.mockResolvedValue('OK');
        mockRedis.get.mockResolvedValueOnce(mockDailyPuzzles);
        mockRedis.incr.mockResolvedValueOnce(1);
        mockRedis.mget.mockResolvedValue([null, null, null, null]);

        const response = await action(
          createActionArgs('/api/chesser-guesser/submit', createRequestBody({ ...validSubmission, guess })),
        );

        const result = await response.json();
        expect(result.score).toBeCloseTo(expectedScore, 0);
      }
    });

    it('should update total score correctly', async () => {
      mockRedis.get.mockResolvedValueOnce(mockDailyPuzzles);
      mockRedis.incr.mockResolvedValueOnce(1);
      mockRedis.mget.mockResolvedValueOnce([null, null, null, null]);

      const response1 = await action(
        createActionArgs('/api/chesser-guesser/submit', createRequestBody({ ...validSubmission, puzzleIndex: 0 })),
      );

      const result1 = await response1.json();
      const firstScore = result1.score;
      const firstTotalScore = result1.totalScore;

      mockRedis.get.mockClear();
      mockRedis.set.mockClear();
      mockRedis.mget.mockClear();
      mockRedis.set.mockResolvedValue('OK');
      mockRedis.get.mockResolvedValueOnce(mockDailyPuzzles);
      mockRedis.incr.mockResolvedValueOnce(2);
      mockRedis.mget.mockResolvedValueOnce([JSON.stringify({ score: firstScore }), null, null, null]);

      const response2 = await action(
        createActionArgs('/api/chesser-guesser/submit', createRequestBody({ ...validSubmission, puzzleIndex: 1 })),
      );

      const result2 = await response2.json();
      expect(result2.totalScore).toBeGreaterThan(firstTotalScore);
    });

    it('should update leaderboard', async () => {
      const mockScore = 95;
      mockRedis.get.mockResolvedValueOnce(mockDailyPuzzles);
      mockRedis.incr.mockResolvedValueOnce(4);
      mockRedis.mget.mockResolvedValueOnce([
        JSON.stringify({ score: mockScore }),
        JSON.stringify({ score: mockScore }),
        JSON.stringify({ score: mockScore }),
        null,
      ]);

      const response = await action(
        createActionArgs('/api/chesser-guesser/submit', createRequestBody({ ...validSubmission, puzzleIndex: 3 })),
      );

      expect(response.status).toBe(200);
      expect(mockRedis.zadd).toHaveBeenCalledWith(
        'chesserGuesser:leaderboard:2024-01-15',
        expect.any(Number),
        'testuser123',
      );
    });

    it('should set TTL on all stored data', async () => {
      const mockScore = 95;
      mockRedis.get.mockResolvedValueOnce(mockDailyPuzzles);
      mockRedis.incr.mockResolvedValueOnce(4);
      mockRedis.mget.mockResolvedValueOnce([
        JSON.stringify({ score: mockScore }),
        JSON.stringify({ score: mockScore }),
        JSON.stringify({ score: mockScore }),
        null,
      ]);

      const response = await action(
        createActionArgs('/api/chesser-guesser/submit', createRequestBody({ ...validSubmission, puzzleIndex: 3 })),
      );
      expect(response.status).toBe(200);

      const TTL_7_DAYS = 7 * 24 * 60 * 60;

      expect(mockRedis.set).toHaveBeenCalledWith(expect.any(String), expect.any(String), 'EX', TTL_7_DAYS, 'NX');

      const setexCalls = mockRedis.setex.mock.calls;
      expect(setexCalls.length).toBeGreaterThan(0);
      setexCalls.forEach((call: any[]) => {
        expect(call[1]).toBe(TTL_7_DAYS);
      });

      expect(mockRedis.expire).toHaveBeenCalledWith('chesserGuesser:leaderboard:2024-01-15', TTL_7_DAYS);
    });

    it('should track puzzles completed', async () => {
      mockRedis.get.mockResolvedValueOnce(mockDailyPuzzles);
      mockRedis.incr.mockResolvedValueOnce(1);
      mockRedis.mget.mockResolvedValueOnce([null, null, null, null]);

      const response = await action(
        createActionArgs('/api/chesser-guesser/submit', createRequestBody(validSubmission)),
      );

      const result = await response.json();
      expect(result.puzzlesCompleted).toBe(1);

      expect(mockRedis.incr).toHaveBeenCalledWith('chesserGuesser:completed:2024-01-15:testuser123');
      expect(mockRedis.expire).toHaveBeenCalledWith('chesserGuesser:completed:2024-01-15:testuser123', 604800);
    });

    it('should store submission data with timestamp', async () => {
      mockRedis.get.mockResolvedValueOnce(mockDailyPuzzles);
      mockRedis.incr.mockResolvedValueOnce(1);
      mockRedis.mget.mockResolvedValueOnce([null, null, null, null]);

      const beforeTimestamp = Date.now();

      await action(createActionArgs('/api/chesser-guesser/submit', createRequestBody(validSubmission)));

      const afterTimestamp = Date.now();

      expect(mockRedis.set).toHaveBeenCalled();
      const setCall = mockRedis.set.mock.calls[0];
      const submissionData = JSON.parse(setCall[1]);
      expect(submissionData.timestamp).toBeGreaterThanOrEqual(beforeTimestamp);
      expect(submissionData.timestamp).toBeLessThanOrEqual(afterTimestamp);
    });

    it('should reject non-POST requests', async () => {
      const response = await action(
        createActionArgs('/api/chesser-guesser/submit', createRequestBody(validSubmission, 'GET')),
      );

      expect(response.status).toBe(405);
      const result = await response.json();
      expect(result.error).toContain('Method not allowed');
    });

    it('should handle Redis errors gracefully', async () => {
      mockRedis.get.mockResolvedValueOnce(mockDailyPuzzles).mockRejectedValue(new Error('Redis connection failed'));
      mockRedis.set.mockRejectedValue(new Error('Redis connection failed'));

      const response = await action(
        createActionArgs('/api/chesser-guesser/submit', createRequestBody(validSubmission)),
      );

      expect(response.status).toBe(500);
      const result = await response.json();
      expect(result.error).toContain('Failed to submit');
    });
  });

  describe('Score Calculation Edge Cases', () => {
    const createRequest = (body: any, method: string = 'POST') => {
      return new Request('http://localhost/api/chesser-guesser/submit', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    };

    it('should handle zero evaluations correctly', async () => {
      const zeroPuzzles = JSON.stringify({
        date: '2024-01-15',
        puzzles: [
          { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', eval: 0 },
          { fen: 'test', eval: 50 },
          { fen: 'test', eval: -80 },
          { fen: 'test', eval: 200 },
        ],
        seed: 20240115,
      });
      mockRedis.get.mockResolvedValueOnce(zeroPuzzles);
      mockRedis.incr.mockResolvedValueOnce(1);
      mockRedis.mget.mockResolvedValueOnce([null, null, null, null]);

      const response = await action(
        createActionArgs('/api/chesser-guesser/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: 'testuser',
            date: '2024-01-15',
            puzzleIndex: 0,
            guess: 0,
          }),
        }),
      );

      const result = await response.json();
      expect(result.score).toBe(0);
    });

    it('should handle extreme evaluations', async () => {
      const extremeCases = [{ guess: 120 }, { guess: -120 }, { guess: 400 }];

      for (const { guess } of extremeCases) {
        mockRedis.get.mockClear();
        mockRedis.set.mockClear();
        mockRedis.mget.mockClear();
        mockRedis.set.mockResolvedValue('OK');
        mockRedis.get.mockResolvedValueOnce(mockDailyPuzzles);
        mockRedis.incr.mockResolvedValueOnce(1);
        mockRedis.mget.mockResolvedValue([null, null, null, null]);

        const response = await action(
          createActionArgs('/api/chesser-guesser/submit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: 'testuser',
              date: '2024-01-15',
              puzzleIndex: 0,
              guess,
            }),
          }),
        );

        const result = await response.json();
        expect(result.score).toBeGreaterThanOrEqual(0);
      }
    });
  });
});
