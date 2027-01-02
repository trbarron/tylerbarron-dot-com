/**
 * Multiple Choice Chess's Redis layer against a real Redis: joining and moving
 * are Lua scripts, which the stubbed Redis in tests/api can't run.
 *
 *   TEST_REDIS_URL=redis://localhost:6379 npx vitest run tests/integration/multiple-choice-chess-game.test.ts
 *
 * Skipped without TEST_REDIS_URL, and refuses anything but a local Redis.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import Redis from 'ioredis';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { action as claimWinAction } from '~/routes/api/multiple-choice-chess/claim-win';
import { action as moveAction } from '~/routes/api/multiple-choice-chess/move';
import { action as resignAction } from '~/routes/api/multiple-choice-chess/resign';
import { loader as stateLoader } from '~/routes/api/multiple-choice-chess/state';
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
} from '~/utils/multiple-choice-chess/game-state.server';
import { createActionArgs, createLoaderArgs } from '../setup';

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
  positions: [],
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

  // Races that once broke a game:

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
      () => resignAction(postJson('/api/multiple-choice-chess/resign', { game_id: id, player_id: 'p_black' })),
    );
    await blackRead.promise;

    const whiteRes = await resignAction(
      postJson('/api/multiple-choice-chess/resign', { game_id: id, player_id: 'p_white' }),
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
      () => resignAction(postJson('/api/multiple-choice-chess/resign', { game_id: id, player_id: 'p_white' })),
    );
    await resignRead.promise;

    const mateRes = await moveAction(
      postJson('/api/multiple-choice-chess/move', {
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
      () => claimWinAction(postJson('/api/multiple-choice-chess/claim-win', { game_id: id, player_id: 'p_white' })),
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

  const COLORS = ['white', 'black'] as const;
  const otherColor = (c: 'white' | 'black') => (c === 'white' ? 'black' : 'white');
  const LONG_AGO = () => String(Date.now() - ABANDONMENT_THRESHOLD_MS - 5_000);

  async function activeGame(fields: Record<string, string> = {}): Promise<string> {
    const id = generateGameId();
    await createGame(id, 'p_white');
    await joinGame(id, 'p_black');
    if (Object.keys(fields).length) await rawRedis.hset(`multipleChoiceChess:game:${id}`, fields);
    return id;
  }

  const play = (id: string, color: 'white' | 'black', move: string, rank: number) =>
    moveAction(
      postJson('/api/multiple-choice-chess/move', {
        game_id: id,
        player_id: `p_${color}`,
        move,
        rank,
        choices: [move, 'a2a3', 'b2b3', 'h2h3'],
      }),
    );

  it.each(COLORS)('gives %s the win when the other player has left, once', async (color) => {
    const gone = otherColor(color);
    const id = await activeGame({ [`${gone}_last_seen`]: LONG_AGO() });
    const claim = () =>
      claimWinAction(postJson('/api/multiple-choice-chess/claim-win', { game_id: id, player_id: `p_${color}` }));
    expect((await claim()).status).toBe(200);
    expect(await getGame(id)).toMatchObject({ status: 'complete', result: color, result_reason: 'abandonment' });
  });

  it('does not let an abandonment claim replace the result of a finished game', async () => {
    const id = await activeGame({ black_last_seen: LONG_AGO() });
    await resignGame(id, 'white');
    expect(await claimWinByAbandonment(id, 'white')).toBe(false);
    expect(await getGame(id)).toMatchObject({ result: 'black', result_reason: 'resignation' });
  });

  it.each(COLORS)('gives the win to the other player when %s resigns', async (color) => {
    const id = await activeGame();
    expect(await resignGame(id, color)).toBe(true);
    expect(await getGame(id)).toMatchObject({ status: 'complete', result: otherColor(color) });
  });

  it.each(COLORS)('marks %s as present, and nobody else, when they poll', async (color) => {
    const poll = (id: string) =>
      stateLoader(createLoaderArgs(`/api/multiple-choice-chess/state?gameId=${id}&playerId=p_${color}`));
    const bothGone = await activeGame({ white_last_seen: LONG_AGO(), black_last_seen: LONG_AGO() });
    await poll(bothGone);
    expect(await claimWinByAbandonment(bothGone, color)).toBe(true);
    const back = await activeGame({ [`${color}_last_seen`]: LONG_AGO() });
    await poll(back);
    expect(await claimWinByAbandonment(back, otherColor(color))).toBe(false);
  });

  it('keeps each side’s score, move count and picks per rank through a game', async () => {
    const id = await activeGame();
    for (const [w, b, rank] of [
      ['e2e4', 'e7e5', 1],
      ['g1f3', 'b8c6', 2],
      ['f1c4', 'f8c5', 4],
      ['d2d3', 'd7d6', 6],
    ] as const) {
      expect((await play(id, 'white', w, rank)).status).toBe(200);
      expect((await play(id, 'black', b, rank)).status).toBe(200);
    }
    const side = (c: string) => ({
      [`${c}_score`]: 10,
      [`${c}_moves`]: 4,
      ...Object.fromEntries([1, 2, 4, 6].map((r) => [`${c}_rank_${r}`, 1])),
    });
    expect(await getGame(id)).toMatchObject({ turn: 'white', status: 'active', ...side('white'), ...side('black') });
    expect((await getGame(id))!.white_last_seen).toBeGreaterThan(Date.now() - 10_000);
  });

  it('ends the game when a position comes up a third time', async () => {
    const id = await activeGame();
    expect((await play(id, 'white', 'e2e4', 1)).status).toBe(200);
    expect((await play(id, 'black', 'e7e5', 1)).status).toBe(200);
    const shuffle = [
      ['white', 'g1f3'],
      ['black', 'g8f6'],
      ['white', 'f3g1'],
      ['black', 'f6g8'],
    ] as const;
    const statuses = [];
    for (const [color, move] of [...shuffle, ...shuffle]) {
      statuses.push(((await (await play(id, color, move, 1)).json()) as { status: string }).status);
    }
    expect(statuses).toEqual([...Array(7).fill('active'), 'complete']);
    expect(await getGame(id)).toMatchObject({ result: 'draw', result_reason: 'repetition' });
  });

  it('calls a fifty-move draw that, not a repetition', async () => {
    const id = await activeGame({ fen: '7k/8/8/8/8/8/R7/K7 w - - 99 80' });
    expect((await play(id, 'white', 'a2b2', 1)).status).toBe(200);
    expect(await getGame(id)).toMatchObject({ status: 'complete', result: 'draw', result_reason: 'fifty_moves' });
  });

  it('ends the game as a draw on stalemate', async () => {
    const id = await activeGame({ fen: '7k/5K2/8/8/8/8/6Q1/8 w - - 0 1' });
    expect(await (await play(id, 'white', 'g2g6', 1)).json()).toMatchObject({ status: 'complete', result: 'draw' });
    expect(await getGame(id)).toMatchObject({ status: 'complete', result: 'draw', result_reason: 'stalemate' });
  });
});
