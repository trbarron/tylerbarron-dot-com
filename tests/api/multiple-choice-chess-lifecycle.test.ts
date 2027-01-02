import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createActionArgs } from '../setup';
import type { GameState } from '~/features/multiple-choice-chess/server/game-state.server';

const store = vi.hoisted(() => ({
  getGame: vi.fn(),
  getAvailableGames: vi.fn(),
  createGame: vi.fn(),
  joinGame: vi.fn(),
  resignGame: vi.fn(),
  claimWinByAbandonment: vi.fn(),
}));
const limiter = vi.hoisted(() => ({ checkRateLimit: vi.fn() }));
vi.mock('~/features/multiple-choice-chess/server/game-state.server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/features/multiple-choice-chess/server/game-state.server')>()),
  ...store,
}));
vi.mock('~/utils/rate-limit.server', () => limiter);

import { action as create } from '~/routes/api/multiple-choice-chess/create';
import { action as join } from '~/routes/api/multiple-choice-chess/join';
import { action as resign } from '~/routes/api/multiple-choice-chess/resign';
import { action as claimWin } from '~/routes/api/multiple-choice-chess/claim-win';

const now = new Date('2026-11-12T12:00:00Z').getTime();
const active: GameState = {
  fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  turn: 'white',
  whiteId: 'p_white-secret',
  blackId: 'p_black-secret',
  whiteScore: 0,
  blackScore: 0,
  whiteMoves: 0,
  blackMoves: 0,
  whiteRank1: 0,
  whiteRank2: 0,
  whiteRank4: 0,
  whiteRank6: 0,
  blackRank1: 0,
  blackRank2: 0,
  blackRank4: 0,
  blackRank6: 0,
  status: 'active',
  result: '',
  resultReason: '',
  lastMove: '',
  lastMoveRank: 0,
  lastMoveChoices: '[]',
  positions: [],
  createdAt: now,
  lastUpdated: now,
  whiteLastSeen: now,
  blackLastSeen: now,
};

type Action = typeof create;
const post = (action: Action, body: unknown) =>
  action(
    createActionArgs('/api/multiple-choice-chess/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
  store.getGame.mockResolvedValue({ ...active });
  store.getAvailableGames.mockResolvedValue([]);
  store.resignGame.mockResolvedValue(true);
  store.claimWinByAbandonment.mockResolvedValue(true);
  limiter.checkRateLimit.mockResolvedValue({ allowed: true, retryAfter: 0 });
});
afterEach(() => vi.useRealTimers());

describe.each([
  { name: 'resign', action: resign, write: store.resignGame },
  { name: 'claimWin', action: claimWin, write: store.claimWinByAbandonment },
])('$name authorization', ({ action, write }) => {
  it('refuses a stranger before changing the game', async () => {
    const res = await post(action, { gameId: 'abc123', playerId: 'p_stranger' });
    expect(res.status).toBe(403);
    expect(write).not.toHaveBeenCalled();
  });

  it.each([{}, { gameId: '../game', playerId: 'p_white-secret' }, { gameId: 'abc123', playerId: 42 }])(
    'rejects malformed identity %j without reading or writing a game',
    async (body) => {
      expect((await post(action, body)).status).toBe(400);
      expect(store.getGame).not.toHaveBeenCalled();
      expect(write).not.toHaveBeenCalled();
    },
  );

  it('refuses a missing game', async () => {
    store.getGame.mockResolvedValue(null);
    expect((await post(action, { gameId: 'abc123', playerId: 'p_white-secret' })).status).toBe(404);
    expect(write).not.toHaveBeenCalled();
  });

  it.each(['waiting', 'complete'])('refuses an inactive %s game', async (status) => {
    store.getGame.mockResolvedValue({ ...active, status });
    expect((await post(action, { gameId: 'abc123', playerId: 'p_white-secret' })).status).toBe(409);
    expect(write).not.toHaveBeenCalled();
  });
});

describe('resign', () => {
  it.each([
    ['p_white-secret', 'white'],
    ['p_black-secret', 'black'],
  ])('only resigns the side belonging to %s', async (playerId, color) => {
    expect((await post(resign, { gameId: ' ABC123 ', playerId })).status).toBe(200);
    expect(store.getGame).toHaveBeenCalledWith('abc123');
    expect(store.resignGame).toHaveBeenCalledExactlyOnceWith('abc123', color);
  });

  it('409s when the game ended between reading and resigning', async () => {
    store.resignGame.mockResolvedValue(false);
    expect((await post(resign, { gameId: 'abc123', playerId: 'p_white-secret' })).status).toBe(409);
  });
});

describe('claimWin abandonment threshold', () => {
  it.each([0, now, now - 89_999, now + 1000])('refuses an opponent last seen at %s', async (lastSeen) => {
    store.getGame.mockResolvedValue({ ...active, blackLastSeen: lastSeen });
    expect((await post(claimWin, { gameId: 'abc123', playerId: active.whiteId })).status).toBe(409);
    expect(store.claimWinByAbandonment).not.toHaveBeenCalled();
  });

  it.each([
    { playerId: active.whiteId, color: 'white', seenField: 'blackLastSeen' },
    { playerId: active.blackId, color: 'black', seenField: 'whiteLastSeen' },
  ])('allows $color at exactly 90 seconds using the opponent’s timestamp', async ({ playerId, color, seenField }) => {
    store.getGame.mockResolvedValue({ ...active, [seenField]: now - 90_000 });
    expect((await post(claimWin, { gameId: ' ABC123 ', playerId })).status).toBe(200);
    expect(store.claimWinByAbandonment).toHaveBeenCalledExactlyOnceWith('abc123', color);
  });

  it('409s when the opponent reconnected or the game ended before the claim saved', async () => {
    store.getGame.mockResolvedValue({ ...active, blackLastSeen: now - 90_000 });
    store.claimWinByAbandonment.mockResolvedValue(false);
    expect((await post(claimWin, { gameId: 'abc123', playerId: active.whiteId })).status).toBe(409);
  });
});

describe('join', () => {
  it('refuses a full game without attempting to assign a seat', async () => {
    expect((await post(join, { gameId: 'abc123' })).status).toBe(409);
    expect(store.joinGame).not.toHaveBeenCalled();
  });

  it('refuses a seat lost to another joiner between reading and saving', async () => {
    store.getGame.mockResolvedValue({ ...active, status: 'waiting', blackId: '' });
    store.joinGame.mockResolvedValue(null);
    expect((await post(join, { gameId: 'abc123' })).status).toBe(409);
  });

  it('returns only the joining player’s secret and a public game state', async () => {
    store.getGame.mockResolvedValue({ ...active, status: 'waiting', blackId: '' });
    store.joinGame.mockImplementation(async (_gameId, playerId) => ({ ...active, blackId: playerId }));
    const res = await post(join, { gameId: ' ABC123 ' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ gameId: 'abc123', color: 'black', state: { you: 'black' } });
    expect(body.playerId).toMatch(/^p_[0-9a-f-]{36}$/);
    expect(body.state).not.toHaveProperty('whiteId');
    expect(body.state).not.toHaveProperty('blackId');
    expect(JSON.stringify(body)).not.toContain(active.whiteId);
    expect(store.joinGame).toHaveBeenCalledExactlyOnceWith('abc123', body.playerId);
  });

  it('reports an empty quick-match queue without changing any game', async () => {
    expect((await post(join, {})).status).toBe(404);
    expect(store.getGame).not.toHaveBeenCalled();
    expect(store.joinGame).not.toHaveBeenCalled();
  });
});

describe('create', () => {
  it('enforces the address quota before allocating a game', async () => {
    limiter.checkRateLimit.mockResolvedValue({ allowed: false, retryAfter: 120 });
    const res = await post(create, {});
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('120');
    expect(store.getGame).not.toHaveBeenCalled();
    expect(store.createGame).not.toHaveBeenCalled();
    expect(limiter.checkRateLimit).toHaveBeenCalledWith(expect.any(Request), 'multipleChoiceChess', 'create', {
      max: 20,
      windowSeconds: 3600,
    });
  });

  it('returns only the creator’s secret and a public game state', async () => {
    store.getGame.mockResolvedValue(null);
    store.createGame.mockImplementation(async (_gameId, playerId) => ({ ...active, whiteId: playerId, blackId: '' }));
    const res = await post(create, {});
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ color: 'white', state: { you: 'white' } });
    expect(body.gameId).toMatch(/^[a-z0-9]{6}$/);
    expect(body.playerId).toMatch(/^p_[0-9a-f-]{36}$/);
    expect(body.state).not.toHaveProperty('whiteId');
    expect(body.state).not.toHaveProperty('blackId');
    expect(store.createGame).toHaveBeenCalledExactlyOnceWith(body.gameId, body.playerId);
  });
});

it.each([
  { name: 'create', action: create },
  { name: 'join', action: join },
  { name: 'resign', action: resign },
  { name: 'claimWin', action: claimWin },
])('$name refuses non-POST methods before reading or writing games', async ({ action }) => {
  const res = await action(createActionArgs('/api/multiple-choice-chess/action', { method: 'GET' }));
  expect(res.status).toBe(405);
  for (const fn of Object.values(store)) expect(fn).not.toHaveBeenCalled();
  expect(limiter.checkRateLimit).not.toHaveBeenCalled();
});
