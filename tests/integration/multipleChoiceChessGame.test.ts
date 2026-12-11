/**
 * Multiple Choice Chess's Redis layer against a real Redis: joining and moving
 * are Lua scripts, which the stubbed Redis in tests/api can't run.
 *
 *   TEST_REDIS_URL=redis://localhost:6379 npx vitest run tests/integration/multipleChoiceChessGame.test.ts
 *
 * Skipped without TEST_REDIS_URL, and refuses anything but a local Redis.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import Redis from 'ioredis';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { action as claimWinAction } from '~/routes/api/multipleChoiceChess/claimWin';
import { action as moveAction } from '~/routes/api/multipleChoiceChess/move';
import { action as resignAction } from '~/routes/api/multipleChoiceChess/resign';
import {
  ABANDONMENT_THRESHOLD_MS,
  applyMove,
  claimWinByAbandonment,
  createGame,
  generateGameId,
  getGame,
  INITIAL_FEN,
  joinGame,
  resignGame,
  touchPlayer,
  type MoveUpdate,
} from '~/utils/multipleChoiceChess/gameState.server';
import { createActionArgs } from '../setup';

const url = process.env.TEST_REDIS_URL;
const isLocal = Boolean(url && /^redis:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/\d+)?$/.test(url));
if (url && !isLocal) throw new Error(`TEST_REDIS_URL must be a local Redis, got ${url}`);

const { redisRef } = vi.hoisted(() => ({ redisRef: { client: null as Redis | null } }));
vi.mock('~/utils/redis.server', () => ({ getRedisClient: () => redisRef.client }));

const reqCtx = new AsyncLocalStorage<{ pauseAfterGetGame?: () => Promise<void> }>();

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const postJson = (path: string, body: unknown) =>
  createActionArgs(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const e4: MoveUpdate = {
  fen: AFTER_E4,
  turn: 'black',
  move: 'e2e4',
  rank: 1,
  choices: ['e2e4', 'd2d4', 'c2c4', 'g1f3'],
  whiteScore: 4,
  blackScore: 0,
  whiteMoves: 1,
  blackMoves: 0,
  whiteRank1: 1,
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
};

describe.skipIf(!isLocal)('multipleChoiceChess gameState.server (real Redis)', () => {
  let rawRedis: Redis;

  beforeAll(() => {
    rawRedis = new Redis(url!, { maxRetriesPerRequest: 2 });
    redisRef.client = new Proxy(rawRedis, {
      get(target, prop, receiver) {
        if (prop === 'hgetall') {
          return async (...args: unknown[]) => {
            const res = await (target.hgetall as (...a: unknown[]) => Promise<unknown>)(...args);
            const ctx = reqCtx.getStore();
            if (ctx?.pauseAfterGetGame) await ctx.pauseAfterGetGame();
            return res;
          };
        }
        const val: unknown = Reflect.get(target, prop, receiver);
        return typeof val === 'function' ? (val as (...a: unknown[]) => unknown).bind(target) : val;
      },
    });
  });
  afterAll(async () => {
    await rawRedis?.quit();
  });

  it('gives the black seat to exactly one of several simultaneous joiners', async () => {
    const id = generateGameId();
    await createGame(id, 'p_white');
    const joined = await Promise.all(['a', 'b', 'c', 'd', 'e'].map((p) => joinGame(id, `p_${p}`)));
    const winners = joined.filter(Boolean);
    expect(winners).toHaveLength(1);
    const game = await getGame(id);
    expect(game?.status).toBe('active');
    expect(game?.black_id).toBe(winners[0]!.black_id);
    expect(game?.white_id).toBe('p_white');
  });

  it('applies a move sent twice only once', async () => {
    const id = generateGameId();
    await createGame(id, 'p_white');
    await joinGame(id, 'p_black');
    const saved = await Promise.all([applyMove(id, INITIAL_FEN, e4), applyMove(id, INITIAL_FEN, e4)]);
    expect(saved.filter(Boolean)).toHaveLength(1);
    const game = await getGame(id);
    expect(game).toMatchObject({ fen: AFTER_E4, turn: 'black', white_score: 4, white_moves: 1, last_move: 'e2e4' });
    expect(JSON.parse(game!.last_move_choices)).toEqual(e4.choices);
  });

  it('does not apply a move to a game that has ended', async () => {
    const id = generateGameId();
    await createGame(id, 'p_white');
    await joinGame(id, 'p_black');
    expect(await resignGame(id, 'black')).toBe(true);
    expect(await applyMove(id, INITIAL_FEN, e4)).toBe(false);
    expect((await getGame(id))?.fen).toBe(INITIAL_FEN);
  });

  // Regression tests for concurrency bugs found by Wunderspec (`tests/specs/multiple_choice_chess.py`):

  it('gives exactly one 200 and preserves the winner when both players resign concurrently', async () => {
    const id = generateGameId();
    await createGame(id, 'p_white');
    await joinGame(id, 'p_black');

    const blackRead = deferred();
    const blackResume = deferred();

    const blackResignP = reqCtx.run(
      {
        pauseAfterGetGame: async () => {
          blackRead.resolve();
          await blackResume.promise;
        },
      },
      () => resignAction(postJson('/api/multipleChoiceChess/resign', { game_id: id, player_id: 'p_black' })),
    );
    await blackRead.promise;

    const whiteRes = await resignAction(
      postJson('/api/multipleChoiceChess/resign', { game_id: id, player_id: 'p_white' }),
    );
    blackResume.resolve();
    const blackRes = await blackResignP;

    expect(whiteRes.status).toBe(200);
    expect(blackRes.status).toBe(409);
    const final = await getGame(id);
    expect(final).toMatchObject({ status: 'complete', result: 'black', result_reason: 'resignation' });
  });

  it('does not let a stale resign overwrite a completed checkmate', async () => {
    const id = generateGameId();
    await createGame(id, 'p_white');
    await joinGame(id, 'p_black');
    const mateInOneFen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
    await rawRedis.hset(`multipleChoiceChess:game:${id}`, { fen: mateInOneFen, turn: 'white' });

    const resignRead = deferred();
    const resignResume = deferred();

    const resignP = reqCtx.run(
      {
        pauseAfterGetGame: async () => {
          resignRead.resolve();
          await resignResume.promise;
        },
      },
      () => resignAction(postJson('/api/multipleChoiceChess/resign', { game_id: id, player_id: 'p_white' })),
    );
    await resignRead.promise;

    const mateRes = await moveAction(
      postJson('/api/multipleChoiceChess/move', {
        game_id: id,
        player_id: 'p_white',
        move: 'h5f7',
        rank: 1,
        choices: ['h5f7', 'h5e5', 'c4f7', 'b1c3'],
      }),
    );
    resignResume.resolve();
    const resignRes = await resignP;

    expect(mateRes.status).toBe(200);
    expect(resignRes.status).toBe(409);
    const final = await getGame(id);
    expect(final).toMatchObject({ status: 'complete', result: 'white', result_reason: 'checkmate' });
  });

  it('rejects a stale abandonment claim when the opponent reconnects before the claim writes', async () => {
    const id = generateGameId();
    await createGame(id, 'p_white');
    await joinGame(id, 'p_black');
    await rawRedis.hset(`multipleChoiceChess:game:${id}`, {
      black_last_seen: String(Date.now() - ABANDONMENT_THRESHOLD_MS - 5_000),
    });

    const claimRead = deferred();
    const claimResume = deferred();

    const claimP = reqCtx.run(
      {
        pauseAfterGetGame: async () => {
          claimRead.resolve();
          await claimResume.promise;
        },
      },
      () => claimWinAction(postJson('/api/multipleChoiceChess/claimWin', { game_id: id, player_id: 'p_white' })),
    );
    await claimRead.promise;

    await touchPlayer(id, 'black');
    claimResume.resolve();
    const claimRes = await claimP;

    expect(claimRes.status).toBe(409);
    const final = await getGame(id);
    expect(final).toMatchObject({ status: 'active', result: '', result_reason: '' });
  });

  it('refreshes the mover’s last_seen atomically inside applyMove so an immediate abandonment claim fails', async () => {
    const id = generateGameId();
    await createGame(id, 'p_white');
    await joinGame(id, 'p_black');
    await rawRedis.hset(`multipleChoiceChess:game:${id}`, {
      white_last_seen: String(Date.now() - ABANDONMENT_THRESHOLD_MS - 5_000),
    });

    expect(await applyMove(id, INITIAL_FEN, e4)).toBe(true);
    expect(await claimWinByAbandonment(id, 'black')).toBe(false);
    const final = await getGame(id);
    expect(final?.status).toBe('active');
  });

  it('does not create a zombie hash when touchPlayer runs on an expired game', async () => {
    const id = generateGameId();
    await touchPlayer(id, 'white');
    expect(await rawRedis.exists(`multipleChoiceChess:game:${id}`)).toBe(0);
  });
});
