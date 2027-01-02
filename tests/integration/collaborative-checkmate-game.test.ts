/**
 * Needs a live local Redis because fake Redis can't run the Lua CAS/lock scripts
 * (run with `npm run test:redis`). Stockfish and Maia are stubbed and only `Date` is faked.
 */

import Redis from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getGame, joinGame, listOpenGames, playerAction } from '~/features/collaborative-checkmate/server/game.server';
import { GamePhase, SELECTION_MS, type PublicGame } from '~/features/collaborative-checkmate/lib/types';

const url = process.env.TEST_REDIS_URL;
const isLocal = Boolean(url && /^redis:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/\d+)?$/.test(url));
if (url && !isLocal) throw new Error(`TEST_REDIS_URL must be a local Redis, got ${url}`);

const { evaluate, maia, redisRef } = vi.hoisted(() => ({
  evaluate: vi.fn(),
  maia: vi.fn(),
  redisRef: { client: null as Redis | null },
}));
vi.mock('~/utils/redis.server', () => ({ getRedisClient: () => redisRef.client }));
vi.mock('~/utils/chess/stockfish.server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/utils/chess/stockfish.server')>()),
  evaluate: (...args: unknown[]) => evaluate(...args),
}));
vi.mock('~/utils/chess/maia/maia.server', () => ({ maiaMove: (...args: unknown[]) => maia(...args) }));

const PLAYERS = ['ann', 'bo', 'cy', 'di'];
const T0 = new Date('2026-10-18T12:00:00Z').getTime();
let now = T0;
const advance = (ms: number) => {
  now += ms;
  vi.setSystemTime(now);
};
const newId = () => `t-${Math.random().toString(36).slice(2, 10)}`;
const redis = () => redisRef.client!;
const stat = async (field: string) => Number((await redis().hget('collaborativeCheckmate:stats', field)) ?? 0);
const decisions = (g: PublicGame) =>
  g.log.filter((l) => l.type === 'engine' || / plays | agreed: |random/.test(l.message));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/** Play to 1. f3 e5 2. g4 with Black teammates disagreeing on d8h4 (mate) vs a7a6, past the deadline. */
async function readyForCheckmateDecision(): Promise<string> {
  const id = await startedGame();
  const setup: [string, string[]][] = [
    ['f2f3', ['ann', 'bo']],
    ['e7e5', ['cy', 'di']],
    ['g2g4', ['ann', 'bo']],
  ];
  for (const [move, team] of setup) {
    for (const p of team) await playerAction(id, p, { type: 'submit_move', move });
    for (const p of team) await playerAction(id, p, { type: 'lock_in' });
  }
  await playerAction(id, 'cy', { type: 'submit_move', move: 'd8h4' });
  await playerAction(id, 'di', { type: 'submit_move', move: 'a7a6' });
  advance(SELECTION_MS + 1);
  return id;
}

async function startedGame(): Promise<string> {
  const id = newId();
  for (const p of PLAYERS) await joinGame(id, p);
  for (const p of PLAYERS) await playerAction(id, p, { type: 'ready' });
  return id;
}

/** Everyone polls at once, as the 500 ms loop would after a deadline. */
const pollAll = (id: string, times = 2) =>
  Promise.all(Array.from({ length: times }, () => PLAYERS.map((p) => getGame(id, p))).flat());

describe.skipIf(!isLocal)('collaborativeCheckmate game.server (real Redis)', () => {
  beforeAll(() => {
    redisRef.client = new Redis(url!, { maxRetriesPerRequest: 2 });
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  beforeEach(() => {
    advance(60_000);
    evaluate.mockReset();
    maia.mockReset();
    maia.mockResolvedValue('e7e5');
    // White's e4 is better for White than anything else: the position after it scores -50 for Black to move.
    evaluate.mockImplementation(async (fen: string) => ({ type: 'cp', value: fen.includes('4P3') ? -50 : 50 }));
  });

  afterAll(async () => {
    vi.useRealTimers();
    const client = redis();
    const keys: string[] = [];
    let cursor = '0';
    do {
      const [next, batch] = await client.scan(cursor, 'MATCH', 'collaborativeCheckmate:*:t-*', 'COUNT', 500);
      cursor = next;
      keys.push(...batch);
    } while (cursor !== '0');
    if (keys.length) await client.del(...keys);
    const open = await client.zrange('collaborativeCheckmate:open', 0, -1);
    const ours = open.filter((id) => id.startsWith('t-'));
    if (ours.length) await client.zrem('collaborativeCheckmate:open', ...ours);
    await client.quit();
  });

  it('seats four players who join at the same moment, each exactly once', async () => {
    const id = newId();
    await Promise.all(PLAYERS.map((p) => joinGame(id, p)));
    const game = (await getGame(id, 'ann'))!;
    expect(
      Object.values(game.seats)
        .map((s) => s.player)
        .sort(),
    ).toEqual([...PLAYERS].sort());
  });

  it('starts once when everyone readies at the same moment, and leaves the lobby', async () => {
    const id = newId();
    for (const p of PLAYERS) await joinGame(id, p);
    expect((await listOpenGames()).some((g) => g.gameId === id)).toBe(false); // full
    const started = await stat('games_started');
    await Promise.all(PLAYERS.map((p) => playerAction(id, p, { type: 'ready' })));
    await pollAll(id);
    const game = (await getGame(id, 'ann'))!;
    expect(game.phase).toBe('team1_selection');
    expect(game.log.filter((l) => l.message.startsWith('Game on')).length).toBe(1);
    expect(await stat('games_started')).toBe(started + 1);
  });

  it('counts games_started once when concurrent polls both load the ready setup state', async () => {
    const id = newId();
    for (const p of PLAYERS) await joinGame(id, p);
    for (const p of PLAYERS.slice(0, 3)) await playerAction(id, p, { type: 'ready' });
    // Put the fourth seat ready without running advance(), so every poll loads SETUP with all four ready.
    const key = `collaborativeCheckmate:game:${id}`;
    const [data, version] = await redis().hmget(key, 'data', 'version');
    const ready = JSON.parse(data!);
    ready.seats.t2p2.ready = true;
    await redis().hset(key, 'data', JSON.stringify(ready), 'version', String(Number(version) + 1));

    const started = await stat('games_started');
    await Promise.all(PLAYERS.map((p) => getGame(id, p)));
    expect(await stat('games_started')).toBe(started + 1);
  });

  it('decides one move when both lock in while everyone polls', async () => {
    const id = await startedGame();
    await playerAction(id, 'ann', { type: 'submit_move', move: 'f2f3' });
    await playerAction(id, 'bo', { type: 'submit_move', move: 'e2e4' });
    await Promise.all([
      playerAction(id, 'ann', { type: 'lock_in' }),
      playerAction(id, 'bo', { type: 'lock_in' }),
      pollAll(id),
    ]);
    const game = (await getGame(id, 'cy'))!;
    expect(game.moveCount).toBe(1);
    expect(game.lastMove).toBe('e2e4');
    expect(decisions(game).map((l) => l.message)).toEqual(['Engine chose bo’s e4 over ann’s f3']);
    expect(evaluate).toHaveBeenCalledTimes(2);
    expect(game.phase).toBe('team2_selection');
  });

  it('asks the engine once when a disagreement times out and everyone polls at once', async () => {
    const id = await startedGame();
    await playerAction(id, 'ann', { type: 'submit_move', move: 'f2f3' });
    await playerAction(id, 'bo', { type: 'submit_move', move: 'e2e4' });
    advance(SELECTION_MS + 1);
    await pollAll(id, 3);
    const game = (await getGame(id, 'ann'))!;
    expect(game.moveCount).toBe(1);
    expect(decisions(game).map((l) => l.message)).toEqual(['Engine chose bo’s e4 over ann’s f3']);
    expect(evaluate).toHaveBeenCalledTimes(2);
  });

  it('tells the player why an action was refused', async () => {
    const id = await startedGame();
    expect((await playerAction(id, 'cy', { type: 'submit_move', move: 'e7e5' })).error).toMatch(/turn/);
  });

  it('redoes a decision that never finished', async () => {
    const id = await startedGame();
    // As if a Lambda died mid-decision 21 s ago: stuck in "computing", lock long gone.
    const key = `collaborativeCheckmate:game:${id}`;
    const [data, version] = await redis().hmget(key, 'data', 'version');
    const stuck = { ...JSON.parse(data!), phase: 'team1_computing', computingSince: now - 21_000 };
    await redis().hset(key, 'data', JSON.stringify(stuck), 'version', String(Number(version) + 1));
    const game = (await getGame(id, 'ann'))!;
    expect(game.moveCount).toBe(1);
    expect(game.phase).toBe('team2_selection');
  });

  it('records a finished game once, however many polls see the end', async () => {
    const id = await startedGame();
    const [finished, blackWins] = [await stat('games_finished'), await stat('black_wins')];
    const turns: [string, string[]][] = [
      ['f2f3', ['ann', 'bo']],
      ['e7e5', ['cy', 'di']],
      ['g2g4', ['ann', 'bo']],
      ['d8h4', ['cy', 'di']],
    ];
    for (const [move, team] of turns) {
      for (const p of team) await playerAction(id, p, { type: 'submit_move', move });
      await Promise.all([...team.map((p) => playerAction(id, p, { type: 'lock_in' })), pollAll(id)]);
    }
    await pollAll(id, 3);
    const game = (await getGame(id, 'ann'))!;
    expect(game.result).toEqual({ winner: 'black', reason: 'checkmate' });
    expect(game.log.at(-1)?.message).toMatch(/^Checkmate! Black wins/);
    expect(await stat('games_finished')).toBe(finished + 1);
    expect(await stat('black_wins')).toBe(blackWins + 1);
    const last = JSON.parse((await redis().lindex('collaborativeCheckmate:finished', 0))!);
    expect(last).toMatchObject({ id, moves: 4, sameMoves: { t1: 2, t2: 2 } });
  });

  it('leaves the next turn alone when a request gets the lock after the turn was decided', async () => {
    const id = await startedGame();
    await playerAction(id, 'ann', { type: 'submit_move', move: 'e2e4' });
    advance(SELECTION_MS + 1);

    // One poll sees the turn is due, then is held up before it takes the lock.
    const client = redis();
    const set = client.set.bind(client) as (...args: unknown[]) => Promise<'OK' | null>;
    const aboutToLock = deferred<void>();
    const resume = deferred<void>();
    const spy = vi.spyOn(client, 'set').mockImplementationOnce(async (...args: unknown[]) => {
      aboutToLock.resolve();
      await resume.promise;
      return set(...args) as Promise<'OK'>;
    });
    const late = getGame(id, 'cy');
    await aboutToLock.promise;
    expect(await getGame(id, 'di')).toMatchObject({ phase: GamePhase.TEAM2_SELECTION, moveCount: 1 });

    resume.resolve();
    await late;
    spy.mockRestore();
    expect(await getGame(id, 'di')).toMatchObject({ phase: GamePhase.TEAM2_SELECTION, moveCount: 1 });
  });

  it('ignores a stalled worker that wakes up after the game moved on to the next turn', async () => {
    const id = await startedGame();
    await playerAction(id, 'ann', { type: 'submit_move', move: 'e2e4' });
    await playerAction(id, 'bo', { type: 'submit_move', move: 'a2a3' });
    advance(SELECTION_MS + 1);

    const stalledStarted = deferred<void>();
    const stalledEval = deferred<{ type: 'cp'; value: number }>();
    evaluate.mockImplementationOnce(() => {
      stalledStarted.resolve();
      return stalledEval.promise;
    });
    const stalled = getGame(id, 'cy');
    await stalledStarted.promise;
    // White keeps polling, so its seats are still held after the wait.
    await Promise.all(['ann', 'bo'].map((p) => getGame(id, p)));

    // Its lock expires, and a retry decides White's move.
    advance(21_000);
    await redis().del(`collaborativeCheckmate:lock:${id}`);
    const decided = (await getGame(id, 'di'))!;
    expect(decided).toMatchObject({ phase: GamePhase.TEAM2_SELECTION, lastMove: 'e2e4' });

    // The first worker's answer is for White's turn, and it's Black's now.
    stalledEval.resolve({ type: 'cp', value: -50 });
    await stalled;
    const after = (await getGame(id, 'di'))!;
    expect(after).toMatchObject({ phase: GamePhase.TEAM2_SELECTION, lastMove: 'e2e4', fen: decided.fen });
    expect(decisions(after)).toHaveLength(1);
  });

  describe('when a stalled request’s lock expires and a retry decides the same mate', () => {
    /** Two requests are both waiting on the engine; each finishes when its function is called. */
    async function stalledAndRetry() {
      const id = await readyForCheckmateDecision();
      const lockKey = `collaborativeCheckmate:lock:${id}`;
      const [finished, blackWins] = [await stat('games_finished'), await stat('black_wins')];

      async function waitingOnEngine(player: string) {
        const started = deferred<void>();
        const answer = deferred<{ type: 'cp'; value: number }>();
        evaluate.mockImplementationOnce(() => {
          started.resolve();
          return answer.promise;
        });
        const request = getGame(id, player);
        await started.promise;
        return () => {
          answer.resolve({ type: 'cp', value: -9999 });
          return request;
        };
      }

      evaluate.mockResolvedValue({ type: 'cp', value: 0 });
      const finishStalled = await waitingOnEngine('cy');
      advance(21_000);
      await redis().del(lockKey);
      const finishRetry = await waitingOnEngine('di');

      const expectRecordedOnce = async () => {
        expect(await stat('games_finished')).toBe(finished + 1);
        expect(await stat('black_wins')).toBe(blackWins + 1);
        const entries = await redis().lrange('collaborativeCheckmate:finished', 0, 10);
        expect(entries.filter((e) => JSON.parse(e).id === id)).toHaveLength(1);
      };
      return { lockKey, finishStalled, finishRetry, expectRecordedOnce };
    }

    it('keeps the retry’s lock and records the finish once if the stalled one finishes first', async () => {
      const { lockKey, finishStalled, finishRetry, expectRecordedOnce } = await stalledAndRetry();
      const retryLock = await redis().get(lockKey);
      expect(retryLock).toBeTruthy();
      await finishStalled();
      expect(await redis().get(lockKey)).toBe(retryLock);
      await finishRetry();
      expect(await redis().get(lockKey)).toBeNull();
      await expectRecordedOnce();
    });

    it('records the finish once if the retry finishes first', async () => {
      const { finishStalled, finishRetry, expectRecordedOnce } = await stalledAndRetry();
      await finishRetry();
      await finishStalled();
      await expectRecordedOnce();
    });
  });

  it('frees the seat of a player who stopped polling and keeps everyone else', async () => {
    const id = await startedGame();
    advance(20_000);
    await Promise.all(PLAYERS.map((p) => getGame(id, p)));
    advance(20_000);
    await Promise.all(['ann', 'bo', 'cy'].map((p) => getGame(id, p))); // di has gone quiet
    advance(12_000); // di: 32 s silent; the others: 12 s
    const game = (await getGame(id, 'ann'))!;
    expect(Object.values(game.seats).map((s) => s.player)).toEqual(['ann', 'bo', 'cy', null]);
    expect(game.log.filter((l) => l.message === 'di left').length).toBe(1);
  });

  it('writes a newcomer’s presence before the save that seats them', async () => {
    // Otherwise a poll landing in between sees a seated player with no presence and frees the seat.
    const id = newId();
    // Observe the commands on this connection, including MULTI's queued writes.
    // MONITOR adds separate sockets and can receive replies during its startup
    // handshake; a fixed sleep also doesn't guarantee all observations arrived.
    const sent = vi.spyOn(redis(), 'sendCommand');
    try {
      await joinGame(id, 'eve');
      const commands = sent.mock.calls.map(([command]) => [command.name, ...command.args.map(String)]);
      const presence = commands.findIndex((c) => c[0] === 'hset' && c[1].endsWith(`seen:${id}`));
      const presenceCommit = commands.findIndex((c, i) => i > presence && c[0] === 'exec');
      const seating = commands.findIndex((c) => c[0] === 'eval' && c.some((a) => a.includes('"eve"')));
      expect(presence).toBeGreaterThanOrEqual(0);
      expect(presenceCommit).toBeGreaterThan(presence);
      expect(seating).toBeGreaterThan(presenceCommit);
      expect(await redis().hget(`collaborativeCheckmate:seen:${id}`, 'eve')).toBe(String(now));
    } finally {
      sent.mockRestore();
    }
  });

  it('lists public games with their seat count, never private ones', async () => {
    const pub = newId();
    const priv = newId();
    await joinGame(pub, 'ann');
    await joinGame(pub, 'bo');
    await joinGame(priv, 'cy', { isPrivate: true });
    const open = await listOpenGames();
    expect(open.find((g) => g.gameId === pub)?.occupiedSeats).toBe(2);
    expect(open.some((g) => g.gameId === priv)).toBe(false);
  });

  describe('two players against Maia', () => {
    const PAIR = ['ann', 'bo'];

    async function maiaGame(): Promise<string> {
      const id = newId();
      await joinGame(id, 'ann', { elo: 1900 });
      await joinGame(id, 'bo', { elo: 700 }); // the code isn't new, so this is ignored
      for (const p of PAIR) await playerAction(id, p, { type: 'ready' });
      return id;
    }

    async function lockInBoth(id: string, move: string) {
      for (const p of PAIR) await playerAction(id, p, { type: 'submit_move', move });
      await playerAction(id, 'ann', { type: 'lock_in' });
      return (await playerAction(id, 'bo', { type: 'lock_in' })).game!;
    }

    it('starts with two, and has Maia reply once however many polls arrive', async () => {
      const id = await maiaGame();
      expect(await lockInBoth(id, 'e2e4')).toMatchObject({ phase: GamePhase.TEAM2_SELECTION, deadline: null });
      await pollAll(id, 3);
      expect(await getGame(id, 'ann')).toMatchObject({
        phase: GamePhase.TEAM1_SELECTION,
        moveCount: 2,
        lastMove: 'e7e5',
        elo: 1900,
      });
      expect(maia.mock.calls).toEqual([['rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 1900]]);
    });

    it('shows Maia deciding to other polls meanwhile', async () => {
      const id = await maiaGame();
      await lockInBoth(id, 'e2e4');
      const asked = deferred<void>();
      const reply = deferred<string>();
      maia.mockImplementationOnce(() => {
        asked.resolve();
        return reply.promise;
      });
      const thinking = getGame(id, 'ann');
      await asked.promise;
      expect(await getGame(id, 'bo')).toMatchObject({ phase: GamePhase.TEAM2_COMPUTING, moveCount: 1 });
      reply.resolve('c7c5');
      expect(await thinking).toMatchObject({ phase: GamePhase.TEAM1_SELECTION, lastMove: 'c7c5' });
    });

    it('keeps the game going when Maia fails', async () => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      maia.mockRejectedValue(new Error('Download failed'));
      const id = await maiaGame();
      await lockInBoth(id, 'e2e4');
      const game = (await getGame(id, 'ann'))!;
      expect(game).toMatchObject({ phase: GamePhase.TEAM1_SELECTION, moveCount: 2 });
      expect(decisions(game).at(-1)?.message).toMatch(/^Maia didn’t answer, so a random /);
      expect(logged).toHaveBeenCalledTimes(2);
      logged.mockRestore();
    });

    it('counts Maia’s wins apart from Black’s, once', async () => {
      const [maiaWins, blackWins] = [await stat('maia_wins'), await stat('black_wins')];
      const id = await maiaGame();
      for (const [move, reply] of [
        ['f2f3', 'e7e5'],
        ['g2g4', 'd8h4'],
      ]) {
        maia.mockResolvedValue(reply);
        await lockInBoth(id, move);
        await pollAll(id);
      }
      expect((await getGame(id, 'ann'))!.result).toEqual({ winner: 'black', reason: 'checkmate' });
      expect([await stat('maia_wins'), await stat('black_wins')]).toEqual([maiaWins + 1, blackWins]);
      const last = JSON.parse((await redis().lindex('collaborativeCheckmate:finished', 0))!);
      expect(last).toMatchObject({ id, elo: 1900, moves: 4, sameMoves: { t1: 2, t2: 0 } });
    });

    it('is listed with Maia’s rating until the second player joins', async () => {
      const id = newId();
      await joinGame(id, 'ann', { elo: 1200 });
      const listed = async () => (await listOpenGames()).find((g) => g.gameId === id);
      expect(await listed()).toMatchObject({ occupiedSeats: 1, elo: 1200 });
      await joinGame(id, 'bo');
      expect(await listed()).toBeUndefined();
    });
  });
});
