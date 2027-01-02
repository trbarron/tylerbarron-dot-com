/**
 * GET /api/multiple-choice-chess/state must never hand out a player's id: the id
 * is the only thing move, resign and claimWin check.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createLoaderArgs } from '../setup';

const redis = vi.hoisted(() => ({ hgetall: vi.fn(), hset: vi.fn(), eval: vi.fn() }));
vi.mock('~/utils/redis.server', () => ({ getRedisClient: () => redis }));

import { loader } from '~/routes/api/multiple-choice-chess/state';
import { gameId } from '~/contracts/multiple-choice-chess';
import { generatePlayerId } from '~/features/multiple-choice-chess/server/game-state.server';

const stored = {
  fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  turn: 'white',
  whiteId: 'p_white-secret',
  blackId: 'p_black-secret',
  whiteScore: '0',
  blackScore: '0',
  whiteMoves: '0',
  blackMoves: '0',
  status: 'active',
  result: '',
  resultReason: '',
  lastMove: '',
  lastMoveRank: '0',
  lastMoveChoices: '[]',
  createdAt: '1',
  lastUpdated: '1',
  whiteLastSeen: String(Date.now()),
  blackLastSeen: String(Date.now()),
};

const state = (query: string) => loader(createLoaderArgs(`/api/multiple-choice-chess/state?${query}`));

beforeEach(() => {
  redis.hgetall.mockReset().mockResolvedValue(stored);
  redis.hset.mockReset().mockResolvedValue(1);
  redis.eval.mockReset().mockResolvedValue(1);
});

describe('GET /api/multiple-choice-chess/state', () => {
  it("never returns either player's id, to a stranger or to a player", async () => {
    for (const query of ['gameId=abc123', 'gameId=abc123&playerId=p_white-secret']) {
      const text = await (await state(query)).text();
      expect(text).not.toContain('secret');
      expect(JSON.parse(text)).not.toHaveProperty('whiteId');
      expect(JSON.parse(text)).not.toHaveProperty('blackId');
    }
  });

  it('tells a player which side they are, and a stranger nothing', async () => {
    expect((await (await state('gameId=abc123&playerId=p_white-secret')).json()).you).toBe('white');
    expect((await (await state('gameId=abc123&playerId=p_black-secret')).json()).you).toBe('black');
    expect((await (await state('gameId=abc123&playerId=nope')).json()).you).toBeNull();
    expect((await (await state('gameId=abc123')).json()).you).toBeNull();
  });

  it('rejects a malformed game code', async () => {
    expect((await state('gameId=../etc')).status).toBe(400);
  });
});

describe('ids', () => {
  it('player ids are not guessable from the clock', () => {
    const a = generatePlayerId();
    expect(a).toMatch(/^p_[0-9a-f-]{36}$/);
    expect(generatePlayerId()).not.toBe(a);
  });

  it('game codes are normalised once', () => {
    expect(gameId().parse(' ABC123 ')).toBe('abc123');
    expect(gameId().safeParse('a b').success).toBe(false);
    expect(gameId().safeParse(42).success).toBe(false);
  });
});
