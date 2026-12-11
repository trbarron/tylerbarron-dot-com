/**
 * Spec-driven conformance tests for Multiple Choice Chess's Redis + Lambda
 * coordination (`app/utils/multipleChoiceChess/gameState.server.ts` + API routes).
 *
 * Replays 30 deterministic ITF traces generated from the Wunderspec protocol
 * specification (`tests/specs/multiple_choice_chess.py`) against the real API
 * route handlers (`join`, `move`, `resign`, `claimWin`, `state`), real
 * `gameState.server.ts`, real `chess.js`, and a real local Redis, checking
 * Redis state (`status`, `turn`, `ply`, `result`, `result_reason`, `seen_fresh`)
 * and HTTP outcomes (`joins_succeeded`, `terminal_acks`) after every step.
 *
 * Regenerate traces after changing the spec:
 *   node scripts/generate-mcc-traces.mjs
 *
 * Uses Redis logical DB 2 on TEST_REDIS_URL so keys stay isolated from other
 * real-Redis suites (DB 0 / DB 1). Skipped without TEST_REDIS_URL, and refuses
 * any non-local Redis.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';
import Redis from 'ioredis';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { action as claimWinAction } from '~/routes/api/multipleChoiceChess/claimWin';
import { action as joinAction } from '~/routes/api/multipleChoiceChess/join';
import { action as moveAction } from '~/routes/api/multipleChoiceChess/move';
import { action as resignAction } from '~/routes/api/multipleChoiceChess/resign';
import { loader as stateLoader } from '~/routes/api/multipleChoiceChess/state';
import { ABANDONMENT_THRESHOLD_MS, createGame, getGame } from '~/utils/multipleChoiceChess/gameState.server';
import { createActionArgs, createLoaderArgs } from '../setup';

const url = process.env.TEST_REDIS_URL;
const isLocal = Boolean(url && /^redis:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/\d+)?$/.test(url));
if (url && !isLocal) throw new Error(`TEST_REDIS_URL must be a local Redis, got ${url}`);

const { redisRef } = vi.hoisted(() => ({ redisRef: { client: null as Redis | null } }));
vi.mock('~/utils/redis.server', () => ({ getRedisClient: () => redisRef.client }));

type Color = 'white' | 'black';
type ReqPc = 'idle' | 'join_checked' | 'move_checked' | 'resign_checked' | 'claim_checked';

interface SpecState {
  status: 'waiting' | 'active' | 'complete';
  turn: Color;
  ply: number;
  result: 'none' | 'white' | 'black' | 'draw';
  result_reason: 'none' | 'checkmate' | 'draw' | 'resignation' | 'abandonment';
  seen_fresh: Record<Color, boolean>;
  req_pc: Record<Color, ReqPc>;
  req_ply: Record<Color, number>;
  joins_succeeded: number;
  terminal_acks: number;
  result_overwritten: boolean;
  claimed_live_opponent: boolean;
}

interface ItfTraceFile {
  states: Record<string, unknown>[];
}

// Legal 10-ply mutual-mate opening with halfmove clock 99:
//   ply 0 (White): h5f7 = checkmate, g1f3 = 50-move draw, a2a3 = continue (resets halfmove clock)
//   ply 1 (Black): h4f2 = checkmate, a7a6 = continue
const BASE_FEN = 'rn2k1nr/ppp2ppp/3p4/2b1p1BQ/2B1P1bq/3P4/PPP2PPP/RN2K1NR w KQkq - 99 6';
const PLY_CHOICES: Record<number, { mate: string; draw?: string; next: string; choices: string[] }> = {
  0: { mate: 'h5f7', draw: 'g1f3', next: 'a2a3', choices: ['h5f7', 'g1f3', 'a2a3', 'b2b3'] },
  1: { mate: 'h4f2', next: 'a7a6', choices: ['h4f2', 'a7a6', 'b7b6', 'g8f6'] },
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
    status: raw.status as SpecState['status'],
    turn: raw.turn as Color,
    ply: Number(parseItfValue(raw.ply)),
    result: raw.result as SpecState['result'],
    result_reason: raw.result_reason as SpecState['result_reason'],
    seen_fresh: parseItfValue(raw.seen_fresh) as Record<Color, boolean>,
    req_pc: parseItfValue(raw.req_pc) as Record<Color, ReqPc>,
    req_ply: parseItfValue(raw.req_ply) as Record<Color, number>,
    joins_succeeded: Number(parseItfValue(raw.joins_succeeded)),
    terminal_acks: Number(parseItfValue(raw.terminal_acks)),
    result_overwritten: Boolean(raw.result_overwritten),
    claimed_live_opponent: Boolean(raw.claimed_live_opponent),
  };
}

function deferred<T = void>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

interface ReqSlot {
  kind: 'join' | 'move' | 'resign' | 'claim';
  reads: number;
  promise: Promise<Response>;
  parked: boolean;
  parkedWaiter: ReturnType<typeof deferred<void>> | null;
  gate: ReturnType<typeof deferred<void>> | null;
}

const reqCtx = new AsyncLocalStorage<Color>();

const postJson = (routePath: string, body: unknown) =>
  createActionArgs(routePath, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const TRACES_PATH = path.resolve(import.meta.dirname, '..', 'specs', 'multiple_choice_chess.itf.ndjson');
const traces: { index: number; states: SpecState[] }[] = fs
  .readFileSync(TRACES_PATH, 'utf-8')
  .trim()
  .split('\n')
  .map((line, index) => ({
    index,
    states: (JSON.parse(line) as ItfTraceFile).states.map(parseItfState),
  }));

describe.skipIf(!isLocal)('multipleChoiceChess Wunderspec ITF conformance (real Redis)', () => {
  let rawRedis: Redis;
  let now = new Date('2026-12-10T12:00:00Z').getTime();
  let slots: Partial<Record<Color, ReqSlot>> = {};

  const waitParked = async (c: Color) => {
    const slot = slots[c]!;
    if (slot.parked) return;
    slot.parkedWaiter = deferred<void>();
    await slot.parkedWaiter.promise;
  };

  const resume = (c: Color) => {
    const slot = slots[c]!;
    const gate = slot.gate!;
    slot.gate = null;
    slot.parked = false;
    gate.resolve();
  };

  beforeAll(() => {
    rawRedis = new Redis(url!, { db: 2, maxRetriesPerRequest: 2 });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);

    // Pause each tracked HTTP request right after its initial getGame() read so
    // we drive the exact interleavings from each ITF trace without editing prod code.
    redisRef.client = new Proxy(rawRedis, {
      get(target, prop, receiver) {
        if (prop === 'hgetall') {
          return async (...args: unknown[]) => {
            const res = await (target.hgetall as (...a: unknown[]) => Promise<unknown>)(...args);
            const c = reqCtx.getStore();
            const slot = c ? slots[c] : undefined;
            if (slot) {
              slot.reads++;
              if (slot.reads === 1) {
                slot.gate = deferred<void>();
                slot.parked = true;
                slot.parkedWaiter?.resolve();
                slot.parkedWaiter = null;
                await slot.gate.promise;
              }
            }
            return res;
          };
        }
        const val: unknown = Reflect.get(target, prop, receiver);
        return typeof val === 'function' ? (val as (...a: unknown[]) => unknown).bind(target) : val;
      },
    });
  });

  afterAll(async () => {
    vi.useRealTimers();
    const keys: string[] = [];
    let cursor = '0';
    do {
      const [next, batch] = await rawRedis.scan(cursor, 'MATCH', 'multipleChoiceChess:*', 'COUNT', 500);
      cursor = next;
      keys.push(...batch);
    } while (cursor !== '0');
    if (keys.length) await rawRedis.del(...keys);
    await rawRedis.quit();
  });

  function chooseMoveForRead(traceStates: SpecState[], readStepIdx: number, color: Color, ply: number): string {
    const cfg = PLY_CHOICES[ply];
    for (let k = readStepIdx + 1; k < traceStates.length; k++) {
      if (traceStates[k].req_pc[color] === 'idle') {
        const before = traceStates[k - 1];
        const after = traceStates[k];
        if (before.status === 'active' && after.status === 'complete' && after.ply === before.ply + 1) {
          if (after.result === 'draw' && cfg.draw) return cfg.draw;
          return cfg.mate;
        }
        break;
      }
    }
    return cfg.next;
  }

  function normalizeReason(reason: string): SpecState['result_reason'] {
    if (!reason) return 'none';
    if (reason === 'stalemate' || reason === 'insufficient_material' || reason === 'repetition') return 'draw';
    return reason as SpecState['result_reason'];
  }

  async function assertConformance(
    id: string,
    stepIdx: number,
    spec: SpecState,
    joinsSucceeded: number,
    terminalAcks: number,
  ) {
    const game = (await getGame(id))!;
    const realPly = game.white_moves + game.black_moves;
    const realResult = (game.result || 'none') as SpecState['result'];
    const realReason = normalizeReason(game.result_reason);
    const realSeenFresh: Record<Color, boolean> =
      game.status === 'waiting'
        ? { white: true, black: true }
        : {
            white: game.white_last_seen > 0 && now - game.white_last_seen < ABANDONMENT_THRESHOLD_MS,
            black: game.black_last_seen > 0 && now - game.black_last_seen < ABANDONMENT_THRESHOLD_MS,
          };

    expect(
      {
        status: game.status,
        turn: game.turn,
        ply: realPly,
        result: realResult,
        result_reason: realReason,
        seen_fresh: realSeenFresh,
        joins_succeeded: joinsSucceeded,
        terminal_acks: terminalAcks,
      },
      `MCC conformance mismatch at step ${stepIdx}`,
    ).toEqual({
      status: spec.status,
      turn: spec.turn,
      ply: spec.ply,
      result: spec.result,
      result_reason: spec.result_reason,
      seen_fresh: spec.seen_fresh,
      joins_succeeded: spec.joins_succeeded,
      terminal_acks: spec.terminal_acks,
    });
  }

  for (const trace of traces) {
    it(`replays Wunderspec ITF trace #${trace.index} (${trace.states.length} states)`, async () => {
      const id = `mcc${trace.index}${Math.random().toString(36).slice(2, 7)}`;
      const whiteId = `p_white_${trace.index}`;
      let blackId = '';
      let joinsSucceeded = 0;
      let terminalAcks = 0;
      slots = {};

      now += 60_000;
      vi.setSystemTime(now);
      await createGame(id, whiteId);
      await rawRedis.hset(`multipleChoiceChess:game:${id}`, { fen: BASE_FEN });

      try {
        await assertConformance(id, 0, trace.states[0], joinsSucceeded, terminalAcks);

        for (let i = 1; i < trace.states.length; i++) {
          const prev = trace.states[i - 1];
          const next = trace.states[i];
          const changedPlayer = (['white', 'black'] as Color[]).find((c) => prev.req_pc[c] !== next.req_pc[c]);

          if (!changedPlayer) {
            // Presence transition: player_goes_stale or poll_touch
            const staleChanged = (['white', 'black'] as Color[]).find((c) => prev.seen_fresh[c] !== next.seen_fresh[c]);
            if (staleChanged) {
              const field = staleChanged === 'white' ? 'white_last_seen' : 'black_last_seen';
              if (prev.seen_fresh[staleChanged] && !next.seen_fresh[staleChanged]) {
                await rawRedis.hset(`multipleChoiceChess:game:${id}`, {
                  [field]: String(now - ABANDONMENT_THRESHOLD_MS - 1_000),
                });
              } else {
                const pid = staleChanged === 'white' ? whiteId : blackId;
                const res = await stateLoader(
                  createLoaderArgs(`/api/multipleChoiceChess/state?gameId=${id}&playerId=${pid}`),
                );
                expect(res.status).toBe(200);
              }
            }
          } else {
            const c = changedPlayer;
            const fromPc = prev.req_pc[c];
            const toPc = next.req_pc[c];
            const pid = c === 'white' ? whiteId : blackId;

            if (fromPc === 'idle' && toPc === 'join_checked') {
              const slot: ReqSlot = {
                kind: 'join',
                reads: 0,
                promise: Promise.resolve(new Response()),
                parked: false,
                parkedWaiter: null,
                gate: null,
              };
              slots[c] = slot;
              slot.promise = reqCtx.run(c, () =>
                joinAction(postJson('/api/multipleChoiceChess/join', { game_id: id })),
              );
              await waitParked(c);
            } else if (fromPc === 'join_checked' && toPc === 'idle') {
              resume(c);
              const res = await slots[c]!.promise;
              delete slots[c];
              if (res.status === 200) {
                joinsSucceeded++;
                const body = (await res.json()) as { player_id: string };
                blackId = body.player_id;
              } else {
                expect(res.status).toBe(409);
              }
            } else if (fromPc === 'idle' && toPc === 'move_checked') {
              const moveUci = chooseMoveForRead(trace.states, i, c, prev.ply);
              const choices = PLY_CHOICES[prev.ply].choices;
              const slot: ReqSlot = {
                kind: 'move',
                reads: 0,
                promise: Promise.resolve(new Response()),
                parked: false,
                parkedWaiter: null,
                gate: null,
              };
              slots[c] = slot;
              slot.promise = reqCtx.run(c, () =>
                moveAction(
                  postJson('/api/multipleChoiceChess/move', {
                    game_id: id,
                    player_id: pid,
                    move: moveUci,
                    rank: 1,
                    choices,
                  }),
                ),
              );
              await waitParked(c);
            } else if (fromPc === 'move_checked' && toPc === 'idle') {
              resume(c);
              const res = await slots[c]!.promise;
              delete slots[c];
              if (res.status === 200) {
                const body = (await res.json()) as { status: string };
                if (body.status === 'complete') terminalAcks++;
              } else {
                expect(res.status).toBe(409);
              }
            } else if (fromPc === 'idle' && toPc === 'resign_checked') {
              const slot: ReqSlot = {
                kind: 'resign',
                reads: 0,
                promise: Promise.resolve(new Response()),
                parked: false,
                parkedWaiter: null,
                gate: null,
              };
              slots[c] = slot;
              slot.promise = reqCtx.run(c, () =>
                resignAction(postJson('/api/multipleChoiceChess/resign', { game_id: id, player_id: pid })),
              );
              await waitParked(c);
            } else if (fromPc === 'resign_checked' && toPc === 'idle') {
              resume(c);
              const res = await slots[c]!.promise;
              delete slots[c];
              if (res.status === 200) terminalAcks++;
              else expect(res.status).toBe(409);
            } else if (fromPc === 'idle' && toPc === 'claim_checked') {
              const slot: ReqSlot = {
                kind: 'claim',
                reads: 0,
                promise: Promise.resolve(new Response()),
                parked: false,
                parkedWaiter: null,
                gate: null,
              };
              slots[c] = slot;
              slot.promise = reqCtx.run(c, () =>
                claimWinAction(postJson('/api/multipleChoiceChess/claimWin', { game_id: id, player_id: pid })),
              );
              await waitParked(c);
            } else if (fromPc === 'claim_checked' && toPc === 'idle') {
              resume(c);
              const res = await slots[c]!.promise;
              delete slots[c];
              if (res.status === 200) terminalAcks++;
              else expect(res.status).toBe(409);
            } else {
              throw new Error(`Unexpected req_pc transition for ${c}: ${fromPc} -> ${toPc}`);
            }
          }

          await assertConformance(id, i, next, joinsSucceeded, terminalAcks);
        }
      } finally {
        for (const c of ['white', 'black'] as Color[]) {
          const slot = slots[c];
          if (!slot) continue;
          if (slot.gate) resume(c);
          await Promise.allSettled([slot.promise]);
          delete slots[c];
        }
      }
    });
  }
});
