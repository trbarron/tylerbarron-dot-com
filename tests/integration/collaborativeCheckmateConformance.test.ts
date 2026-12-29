/**
 * Replays Wunderspec traces (`tests/specs/collaborative_checkmate.py`; regenerate with
 * `npm run sync:specs -- tests/specs/collaborative_checkmate.spec.mjs`). Uses Redis DB 1 so global stats keys never race
 * with `collaborativeCheckmateGame.test.ts` (DB 0).
 *
 * Traces marked `maia` are replayed with two players against Maia, the rest with four.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';
import Redis from 'ioredis';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getGame, joinGame, playerAction } from '~/utils/collaborativeCheckmate/game.server';
import type { Game } from '~/utils/collaborativeCheckmate/rules';
import { SELECTION_MS } from '~/utils/collaborativeCheckmate/types';

const url = process.env.TEST_REDIS_URL;
const isLocal = Boolean(url && /^redis:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/\d+)?$/.test(url));
if (url && !isLocal) throw new Error(`TEST_REDIS_URL must be a local Redis, got ${url}`);

const { evaluateMock, maiaMock, redisRef } = vi.hoisted(() => ({
  evaluateMock: vi.fn(),
  maiaMock: vi.fn(),
  redisRef: { client: null as Redis | null },
}));
vi.mock('~/utils/redis.server', () => ({ getRedisClient: () => redisRef.client }));
vi.mock('~/utils/chess/stockfish.server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/utils/chess/stockfish.server')>()),
  evaluate: (...args: unknown[]) => evaluateMock(...args),
}));
vi.mock('~/utils/chess/maia/maia.server', () => ({ maiaMove: () => maiaMock() }));

type WorkerId = 'w1' | 'w2';
type Pc = 'idle' | 'saw_start' | 'have_lock' | 'choosing' | 'finishing';
type SpecPhase = 'setup' | 'white_select' | 'white_compute' | 'black_select' | 'black_compute' | 'finished';

interface SpecState {
  phase: SpecPhase;
  ply: number;
  turn_due: boolean;
  lock: 'none' | WorkerId;
  stuck: boolean;
  started: number;
  finished: number;
  stole_lock: boolean;
  pc: Record<WorkerId, Pc>;
  w_ply: Record<WorkerId, number>;
}

interface ItfTraceFile {
  states: Record<string, unknown>[];
  maia?: true;
}

const PLAYERS = ['ann', 'bo', 'cy', 'di'] as const;
// Legal 10-ply opening where White has mate (h5f7#) & non-mate (a2a3 / b2b3) on
// plies 0 & 2, and Black has mate (h4f2#) & non-mate (a7a6) on ply 1.
const BASE_MOVES = ['e2e4', 'e7e5', 'f1c4', 'f8c5', 'd1h5', 'd8h4', 'd2d3', 'd7d6', 'c1g5', 'c8g4'];
const TURN_MOVES: Record<number, { team: [string, string]; mate: string; next: string }> = {
  0: { team: ['ann', 'bo'], mate: 'h5f7', next: 'a2a3' },
  1: { team: ['cy', 'di'], mate: 'h4f2', next: 'a7a6' },
  2: { team: ['ann', 'bo'], mate: 'h5f7', next: 'b2b3' },
};

const PHASE_FROM_REAL: Record<string, SpecPhase> = {
  setup: 'setup',
  team1_selection: 'white_select',
  team1_computing: 'white_compute',
  team2_selection: 'black_select',
  team2_computing: 'black_compute',
  cooldown: 'finished',
};

function parseItfValue(v: unknown): unknown {
  if (v && typeof v === 'object') {
    const rec = v as Record<string, unknown>;
    if ('#bigint' in rec) return Number(rec['#bigint']);
    if ('#map' in rec && Array.isArray(rec['#map'])) {
      return Object.fromEntries(
        (rec['#map'] as [unknown, unknown][]).map(([k, val]) => [String(parseItfValue(k)), parseItfValue(val)]),
      );
    }
    if ('#set' in rec && Array.isArray(rec['#set'])) {
      return (rec['#set'] as unknown[]).map(parseItfValue);
    }
  }
  return v;
}

function parseItfState(raw: Record<string, unknown>): SpecState {
  return {
    phase: raw.phase as SpecPhase,
    ply: Number(parseItfValue(raw.ply)),
    turn_due: Boolean(raw.turn_due),
    lock: raw.lock as 'none' | WorkerId,
    stuck: Boolean(raw.stuck),
    started: Number(parseItfValue(raw.started)),
    finished: Number(parseItfValue(raw.finished)),
    stole_lock: Boolean(raw.stole_lock),
    pc: parseItfValue(raw.pc) as Record<WorkerId, Pc>,
    w_ply: parseItfValue(raw.w_ply) as Record<WorkerId, number>,
  };
}

function deferred<T = void>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

interface WorkerSlot {
  mode: 'start' | 'compute';
  multiCount: number;
  evalCount: number;
  choice: 'mate' | 'next';
  promise: Promise<unknown>;
  parkedAt: Pc | null;
  parkedWaiter: ReturnType<typeof deferred<Pc>> | null;
  gate: ReturnType<typeof deferred<unknown>> | null;
}

const workerCtx = new AsyncLocalStorage<WorkerId>();

const TRACES_PATH = path.resolve(import.meta.dirname, '..', 'specs', 'collaborative_checkmate.itf.ndjson');
const traces: { index: number; elo?: number; states: SpecState[] }[] = fs
  .readFileSync(TRACES_PATH, 'utf-8')
  .trim()
  .split('\n')
  .map((line, index) => {
    const { states, maia } = JSON.parse(line) as ItfTraceFile;
    return { index, elo: maia && 1500, states: states.map(parseItfState) };
  });

describe.skipIf(!isLocal)('collaborativeCheckmate Wunderspec ITF conformance (real Redis)', () => {
  let rawRedis: Redis;
  let now = new Date('2026-10-18T12:00:00Z').getTime();
  let slots: Partial<Record<WorkerId, WorkerSlot>> = {};
  let tokenOwner = new Map<string, WorkerId>();

  const park = async (w: WorkerId, at: Pc): Promise<unknown> => {
    const slot = slots[w]!;
    const gate = deferred<unknown>();
    slot.gate = gate;
    slot.parkedAt = at;
    slot.parkedWaiter?.resolve(at);
    slot.parkedWaiter = null;
    return gate.promise;
  };

  const waitParked = async (w: WorkerId, expected: Pc) => {
    const slot = slots[w]!;
    if (slot.parkedAt === expected) return;
    slot.parkedWaiter = deferred<Pc>();
    const got = await slot.parkedWaiter.promise;
    expect(got).toBe(expected);
  };

  const resume = (w: WorkerId, value?: unknown) => {
    const slot = slots[w]!;
    const gate = slot.gate!;
    slot.gate = null;
    slot.parkedAt = null;
    gate.resolve(value);
  };

  beforeAll(() => {
    // Use logical DB 1 so stats/finished lists stay isolated from collaborativeCheckmateGame.test.ts (DB 0).
    rawRedis = new Redis(url!, { db: 1, maxRetriesPerRequest: 2 });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);

    // Wrap real ioredis with AsyncLocalStorage pause gates so we drive exact
    // interleavings without modifying production code.
    redisRef.client = new Proxy(rawRedis, {
      get(target, prop, receiver) {
        if (prop === 'multi') {
          return (...args: Parameters<Redis['multi']>) => {
            const w = workerCtx.getStore();
            const m = target.multi(...args);
            if (!w || !slots[w]) return m;
            const origExec = m.exec.bind(m);
            m.exec = async () => {
              const slot = slots[w];
              if (slot) {
                slot.multiCount++;
                // Pause before update(start)'s load() so two polls can load SETUP concurrently.
                if (slot.mode === 'start' && slot.multiCount === 2) {
                  await park(w, 'saw_start');
                }
              }
              return origExec();
            };
            return m;
          };
        }
        if (prop === 'set') {
          return async (...args: unknown[]) => {
            const w = workerCtx.getStore();
            const res = await (target.set as (...a: unknown[]) => Promise<unknown>)(...args);
            if (w && slots[w] && typeof args[0] === 'string' && args[0].includes(':lock:') && res === 'OK') {
              tokenOwner.set(String(args[1]), w);
              await park(w, 'have_lock');
            }
            return res;
          };
        }
        if (prop === 'del') {
          return async (...args: unknown[]) => {
            const w = workerCtx.getStore();
            if (w && slots[w] && typeof args[0] === 'string' && args[0].includes(':lock:')) {
              await park(w, 'finishing');
            }
            return (target.del as (...a: unknown[]) => Promise<unknown>)(...args);
          };
        }
        if (prop === 'eval') {
          return async (...args: unknown[]) => {
            const w = workerCtx.getStore();
            if (w && slots[w] && typeof args[0] === 'string' && args[0].includes("redis.call('DEL'")) {
              await park(w, 'finishing');
            }
            return (target.eval as (...a: unknown[]) => Promise<unknown>)(...args);
          };
        }
        const val: unknown = Reflect.get(target, prop, receiver);
        return typeof val === 'function' ? (val as (...a: unknown[]) => unknown).bind(target) : val;
      },
    });

    evaluateMock.mockImplementation(async () => {
      const w = workerCtx.getStore();
      if (!w || !slots[w]) return { type: 'cp', value: 0 };
      const slot = slots[w]!;
      slot.evalCount++;
      // chooseMove evaluates pick[0] (mate) first, then pick[1] (non-mate).
      if (slot.evalCount === 1) {
        slot.choice = (await park(w, 'choosing')) as 'mate' | 'next';
        // score = -evaluate(fenAfterMove); lower opponent cp = higher score for moving side.
        return { type: 'cp', value: slot.choice === 'mate' ? -9999 : 50 };
      }
      return { type: 'cp', value: slot.choice === 'mate' ? 50 : -9999 };
    });
    maiaMock.mockImplementation(async () => {
      const choice = (await park(workerCtx.getStore()!, 'choosing')) as 'mate' | 'next';
      return TURN_MOVES[1][choice];
    });
  });

  afterAll(async () => {
    vi.useRealTimers();
    const keys: string[] = [];
    let cursor = '0';
    do {
      const [next, batch] = await rawRedis.scan(cursor, 'MATCH', 'collaborativeCheckmate:*:itf-*', 'COUNT', 500);
      cursor = next;
      keys.push(...batch);
    } while (cursor !== '0');
    if (keys.length) await rawRedis.del(...keys);
    const open = await rawRedis.zrange('collaborativeCheckmate:open', 0, -1);
    const ours = open.filter((id) => id.startsWith('itf-'));
    if (ours.length) await rawRedis.zrem('collaborativeCheckmate:open', ...ours);
    await rawRedis.quit();
  });

  async function refreshPresence(id: string) {
    const args: string[] = [];
    for (const p of PLAYERS) args.push(p, String(now));
    await rawRedis.hset(`collaborativeCheckmate:seen:${id}`, ...args);
  }

  async function setupReadyGame(id: string, elo?: number) {
    const players = elo ? PLAYERS.slice(0, 2) : PLAYERS;
    for (const p of players) await joinGame(id, p, { elo });
    for (const p of players.slice(0, -1)) await playerAction(id, p, { type: 'ready' });
    // Put the last seat ready + 10-ply mutual-mate opening into Redis before any poll runs advance().
    const key = `collaborativeCheckmate:game:${id}`;
    const [data, version] = await rawRedis.hmget(key, 'data', 'version');
    const g = JSON.parse(data!) as Game;
    g.seats[elo ? 't1p2' : 't2p2'].ready = true;
    g.moves = [...BASE_MOVES];
    await rawRedis.hset(key, 'data', JSON.stringify(g), 'version', String(Number(version) + 1));
    await refreshPresence(id);
  }

  async function primeTurnForCompute(id: string, ply: number) {
    const turn = TURN_MOVES[ply];
    await refreshPresence(id);
    await playerAction(id, turn.team[0], { type: 'submit_move', move: turn.mate });
    await playerAction(id, turn.team[1], { type: 'submit_move', move: turn.next });
    now += SELECTION_MS + 1;
    vi.setSystemTime(now);
    await refreshPresence(id);
  }

  async function assertConformance(
    id: string,
    stepIdx: number,
    spec: SpecState,
    baseStarted: number,
    baseFinished: number,
  ) {
    const data = await rawRedis.hget(`collaborativeCheckmate:game:${id}`, 'data');
    const game = JSON.parse(data!) as Game;
    const realPhase = PHASE_FROM_REAL[game.phase];
    const realPly = game.moves.length - BASE_MOVES.length;
    const realStarted =
      Number((await rawRedis.hget('collaborativeCheckmate:stats', 'games_started')) ?? 0) - baseStarted;
    const realFinished =
      Number((await rawRedis.hget('collaborativeCheckmate:stats', 'games_finished')) ?? 0) - baseFinished;
    const realFinishedEntries = (await rawRedis.lrange('collaborativeCheckmate:finished', 0, 20))
      .map((s) => JSON.parse(s) as { id: string })
      .filter((e) => e.id === id).length;
    const rawLock = await rawRedis.get(`collaborativeCheckmate:lock:${id}`);
    const realLock = rawLock ? (tokenOwner.get(rawLock) ?? 'unknown') : 'none';

    expect(
      {
        phase: realPhase,
        ply: realPly,
        started: realStarted,
        finished: realFinished,
        finishedEntries: realFinishedEntries,
        lock: realLock,
      },
      `Conformance mismatch at step ${stepIdx}`,
    ).toEqual({
      phase: spec.phase,
      ply: spec.ply,
      started: spec.started,
      finished: spec.finished,
      finishedEntries: spec.finished,
      lock: spec.lock,
    });
  }

  for (const { elo, ...trace } of traces) {
    it(`replays trace #${trace.index} (${trace.states.length} states) ${elo ? 'against Maia' : 'with four players'}`, async () => {
      const id = `itf-${trace.index}-${Math.random().toString(36).slice(2, 8)}`;
      slots = {};
      tokenOwner = new Map();

      now += 60_000;
      vi.setSystemTime(now);
      await setupReadyGame(id, elo);

      const baseStarted = Number((await rawRedis.hget('collaborativeCheckmate:stats', 'games_started')) ?? 0);
      const baseFinished = Number((await rawRedis.hget('collaborativeCheckmate:stats', 'games_finished')) ?? 0);

      try {
        await assertConformance(id, 0, trace.states[0], baseStarted, baseFinished);

        for (let i = 1; i < trace.states.length; i++) {
          const prev = trace.states[i - 1];
          const next = trace.states[i];
          const changedWorker = (['w1', 'w2'] as WorkerId[]).find((w) => prev.pc[w] !== next.pc[w]);

          if (!changedWorker) {
            if (!prev.turn_due && next.turn_due) {
              await primeTurnForCompute(id, prev.ply);
            } else if (!prev.stuck && next.stuck) {
              now += 21_000;
              vi.setSystemTime(now);
              await refreshPresence(id);
              await rawRedis.del(`collaborativeCheckmate:lock:${id}`);
            }
          } else {
            const w = changedWorker;
            const fromPc = prev.pc[w];
            const toPc = next.pc[w];

            if (fromPc === 'idle' && toPc === 'saw_start') {
              const slot: WorkerSlot = {
                mode: 'start',
                multiCount: 0,
                evalCount: 0,
                choice: 'mate',
                promise: Promise.resolve(),
                parkedAt: null,
                parkedWaiter: null,
                gate: null,
              };
              slots[w] = slot;
              slot.promise = workerCtx.run(w, () => getGame(id, null));
              await waitParked(w, 'saw_start');
            } else if (fromPc === 'saw_start' && toPc === 'idle') {
              resume(w);
              await slots[w]!.promise;
              delete slots[w];
            } else if (fromPc === 'idle' && toPc === 'have_lock') {
              const slot: WorkerSlot = {
                mode: 'compute',
                multiCount: 0,
                evalCount: 0,
                choice: 'mate',
                promise: Promise.resolve(),
                parkedAt: null,
                parkedWaiter: null,
                gate: null,
              };
              slots[w] = slot;
              slot.promise = workerCtx.run(w, () => getGame(id, null));
              await waitParked(w, 'have_lock');
            } else if (fromPc === 'have_lock' && (toPc === 'choosing' || toPc === 'finishing')) {
              resume(w);
              await waitParked(w, toPc);
            } else if (fromPc === 'choosing' && toPc === 'finishing') {
              resume(w, next.phase === 'finished' ? 'mate' : 'next');
              await waitParked(w, 'finishing');
            } else if (fromPc === 'finishing' && toPc === 'idle') {
              resume(w);
              await slots[w]!.promise;
              delete slots[w];
            } else {
              throw new Error(`Unexpected pc transition for ${w}: ${fromPc} -> ${toPc}`);
            }
          }

          await assertConformance(id, i, next, baseStarted, baseFinished);
        }
      } finally {
        for (const w of ['w1', 'w2'] as WorkerId[]) {
          const slot = slots[w];
          if (!slot) continue;
          const drain = (async () => {
            for (let k = 0; k < 5; k++) {
              if (slot.gate) resume(w, 'next');
              await new Promise((r) => setTimeout(r, 5));
            }
          })();
          await Promise.allSettled([slot.promise, drain]);
          delete slots[w];
        }
      }
    });
  }
});
