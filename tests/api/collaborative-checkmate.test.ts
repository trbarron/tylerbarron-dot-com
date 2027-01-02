import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createActionArgs, createLoaderArgs } from '../setup';
import { checkRateLimit } from '~/utils/rate-limit.server';

vi.mock('~/utils/rate-limit.server', () => ({
  checkRateLimit: vi.fn(),
}));

import { PlayerAction, gameCode, playerName } from '~/contracts/collaborative-checkmate';
import { publicGame } from '../fixtures/collaborative-checkmate';

const game = vi.hoisted(() => ({
  getGame: vi.fn(),
  joinGame: vi.fn(),
  playerAction: vi.fn(),
  listOpenGames: vi.fn(),
}));
vi.mock('~/features/collaborative-checkmate/server/game.server', () => game);

import { loader as stateLoader } from '~/routes/api/collaborative-checkmate/state';
import { action as joinAction } from '~/routes/api/collaborative-checkmate/join';
import { action as playerActionRoute } from '~/routes/api/collaborative-checkmate/action';
import { loader as availableLoader } from '~/routes/api/collaborative-checkmate/available';

const g1 = publicGame();

const post = (path: string, body: unknown) =>
  createActionArgs(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.mocked(checkRateLimit).mockReset().mockResolvedValue({ allowed: true, retryAfter: 0 });
  Object.values(game).forEach((fn) => fn.mockReset());
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('validation', () => {
  const parseGameId = (raw: unknown) => gameCode().safeParse(raw).data ?? null;
  const parsePlayerId = (raw: unknown) => playerName().safeParse(raw).data ?? null;
  const parseAction = (raw: unknown) => PlayerAction.safeParse(raw).data ?? null;

  it('normalizes game codes and rejects anything else', () => {
    expect(parseGameId('  Friday-Night_2 ')).toBe('friday-night_2');
    for (const bad of ['', 'has space', 'a/b', 'x'.repeat(33), 'émile', 42, null]) expect(parseGameId(bad)).toBeNull();
  });

  it('keeps usernames’ case but limits their characters and length', () => {
    expect(parsePlayerId(' Tyler.B ')).toBe('Tyler.B');
    for (const bad of ['', 'two words', 'x'.repeat(25), '<script>', undefined]) expect(parsePlayerId(bad)).toBeNull();
  });

  it('accepts only the five actions, each in its own shape', () => {
    expect(parseAction({ type: 'take_seat', seat: 't2p1' })).toEqual({ type: 'take_seat', seat: 't2p1' });
    expect(parseAction({ type: 'ready', extra: 1 })).toEqual({ type: 'ready' });
    expect(parseAction({ type: 'submit_move', move: 'e7e8q' })).toEqual({ type: 'submit_move', move: 'e7e8q' });
    for (const bad of [
      null,
      'ready',
      { type: 'take_seat', seat: 't3p1' },
      { type: 'submit_move', move: 'e2e9' },
      { type: 'submit_move', move: 'e7e8k' },
      { type: 'submit_move', move: 'Nf3' },
      { type: 'resign' },
    ]) {
      expect(parseAction(bad)).toBeNull();
    }
  });
});

describe('GET /api/collaborative-checkmate/state', () => {
  it('400s a bad code and 404s a missing game', async () => {
    expect((await stateLoader(createLoaderArgs('/api/collaborative-checkmate/state?gameId=bad code'))).status).toBe(
      400,
    );
    game.getGame.mockResolvedValue(null);
    expect((await stateLoader(createLoaderArgs('/api/collaborative-checkmate/state?gameId=g1'))).status).toBe(404);
  });

  it('returns the game uncached, for the player if the name is valid', async () => {
    game.getGame.mockResolvedValue(g1);
    const res = await stateLoader(createLoaderArgs('/api/collaborative-checkmate/state?gameId=G1&playerId=ann'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(game.getGame).toHaveBeenCalledWith('g1', 'ann');
    await stateLoader(createLoaderArgs('/api/collaborative-checkmate/state?gameId=g1&playerId=bad name'));
    expect(game.getGame).toHaveBeenLastCalledWith('g1', null);
  });

  it('500s when Redis fails', async () => {
    game.getGame.mockRejectedValue(new Error('down'));
    expect((await stateLoader(createLoaderArgs('/api/collaborative-checkmate/state?gameId=g1'))).status).toBe(500);
  });
});

describe('POST /api/collaborative-checkmate/join', () => {
  it('405s other methods and 400s bad input', async () => {
    expect((await joinAction(createActionArgs('/api/collaborative-checkmate/join', { method: 'GET' }))).status).toBe(
      405,
    );
    expect((await joinAction(post('/api/collaborative-checkmate/join', { gameId: 'g1' }))).status).toBe(400);
    const notJson = createActionArgs('/api/collaborative-checkmate/join', { method: 'POST', body: '{' });
    expect((await joinAction(notJson)).status).toBe(400);
    expect(game.joinGame).not.toHaveBeenCalled();
  });

  it('refuses joins past the per-address limit before creating a game', async () => {
    vi.mocked(checkRateLimit).mockResolvedValue({ allowed: false, retryAfter: 3600 });
    const res = await joinAction(post('/api/collaborative-checkmate/join', { gameId: 'g1', playerId: 'ann' }));
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('3600');
    expect(game.joinGame).not.toHaveBeenCalled();
  });

  it('makes a game private only when asked with true', async () => {
    game.joinGame.mockResolvedValue(g1);
    await joinAction(post('/api/collaborative-checkmate/join', { gameId: 'g1', playerId: 'ann', isPrivate: true }));
    expect(game.joinGame).toHaveBeenLastCalledWith('g1', 'ann', { isPrivate: true });
    await joinAction(post('/api/collaborative-checkmate/join', { gameId: 'g1', playerId: 'ann', isPrivate: 'yes' }));
    expect(game.joinGame).toHaveBeenLastCalledWith('g1', 'ann', { isPrivate: false });
  });

  it('passes on Maia’s rating, and refuses one out of range', async () => {
    game.joinGame.mockResolvedValue({ ...g1, elo: 600 });
    const join = (elo: unknown) =>
      joinAction(post('/api/collaborative-checkmate/join', { gameId: 'g1', playerId: 'ann', elo }));
    for (const elo of [600, 2600]) {
      expect((await join(elo)).status).toBe(200);
      expect(game.joinGame).toHaveBeenLastCalledWith('g1', 'ann', { isPrivate: false, elo });
    }
    game.joinGame.mockClear();
    for (const elo of [599, 2601, 1500.5, '1500', null]) expect((await join(elo)).status).toBe(400);
    expect(game.joinGame).not.toHaveBeenCalled();
  });
});

describe('POST /api/collaborative-checkmate/action', () => {
  it('400s a malformed action before touching the game', async () => {
    const res = await playerActionRoute(
      post('/api/collaborative-checkmate/action', { gameId: 'g1', playerId: 'ann', action: { type: 'resign' } }),
    );
    expect(res.status).toBe(400);
    expect(game.playerAction).not.toHaveBeenCalled();
  });

  it('passes a refusal back with the state, and 404s a missing game', async () => {
    game.playerAction.mockResolvedValue({ game: g1, error: 'It isn’t your team’s turn.' });
    const res = await playerActionRoute(
      post('/api/collaborative-checkmate/action', { gameId: 'g1', playerId: 'ann', action: { type: 'lock_in' } }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ game: g1, error: 'It isn’t your team’s turn.' });
    game.playerAction.mockResolvedValue({ game: null, error: 'Game not found.' });
    const missing = await playerActionRoute(
      post('/api/collaborative-checkmate/action', { gameId: 'g1', playerId: 'ann', action: { type: 'ready' } }),
    );
    expect(missing.status).toBe(404);
  });
});

describe('GET /api/collaborative-checkmate/available', () => {
  it('lists open games, and 500s when Redis fails', async () => {
    game.listOpenGames.mockResolvedValue([{ gameId: 'g1', createdAt: 1, occupiedSeats: 2, elo: null }]);
    expect(await (await availableLoader()).json()).toEqual({
      games: [{ gameId: 'g1', createdAt: 1, occupiedSeats: 2, elo: null }],
    });
    game.listOpenGames.mockRejectedValue(new Error('down'));
    expect((await availableLoader()).status).toBe(500);
  });
});
