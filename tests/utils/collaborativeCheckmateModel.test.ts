/**
 * Model check of Collaborative Checkmate's rules: fast-check drives random
 * interleavings of players joining, switching seats, readying, submitting and
 * locking moves, dropping out, the clock moving, and the server advancing the
 * game, then checks the invariants below after every step. A failure prints
 * the shortest sequence of steps that breaks one.
 *
 * The handwritten cases in collaborativeCheckmateRules.test.ts pin specific
 * behavior; this file checks the properties that should hold in every state.
 */

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  act,
  applyMove,
  beginCompute,
  chooseMove,
  due,
  join,
  newGame,
  position,
  start,
  vacateStale,
  type Game,
} from '~/utils/collaborativeCheckmate/rules';
import { GamePhase, SEATS, type PlayerAction } from '~/utils/collaborativeCheckmate/types';

const PLAYERS = ['ann', 'bo', 'cy', 'di', 'ed', 'flo'] as const;
const T0 = 1_000_000;

type Step =
  | { kind: 'join'; player: number }
  | {
      kind: 'act';
      player: number;
      action: 'take_seat' | 'ready' | 'not_ready' | 'submit_move' | 'lock_in';
      pick: number;
    }
  | { kind: 'leave'; player: number }
  /** Every seated client polls, as the page does every second. */
  | { kind: 'poll' }
  | { kind: 'clock'; ms: number }
  | { kind: 'server'; judge: number; random: number };

const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('join' as const), player: fc.nat(PLAYERS.length - 1) }) },
  {
    weight: 6,
    arbitrary: fc.record({
      kind: fc.constant('act' as const),
      player: fc.nat(PLAYERS.length - 1),
      action: fc.constantFrom('take_seat', 'ready', 'not_ready', 'submit_move', 'lock_in'),
      pick: fc.nat(1000),
    }),
  },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('leave' as const), player: fc.nat(PLAYERS.length - 1) }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant('poll' as const) }) },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant('clock' as const),
      ms: fc.oneof({ weight: 4, arbitrary: fc.integer({ min: 0, max: 16_000 }) }, fc.integer({ min: 0, max: 40_000 })),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant('server' as const),
      judge: fc.integer({ min: -500, max: 500 }),
      random: fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
    }),
  },
);

interface World {
  game: Game;
  now: number;
  /** Last poll per player, as game.server.ts records it. */
  seen: Record<string, number>;
}

function toAction(world: World, kind: Extract<Step, { kind: 'act' }>): PlayerAction {
  if (kind.action === 'take_seat') return { type: 'take_seat', seat: SEATS[kind.pick % SEATS.length] };
  if (kind.action === 'submit_move') {
    // Mostly legal moves, sometimes an illegal one to exercise the rejection.
    const legal = position(world.game.moves).moves({ verbose: true });
    if (!legal.length || kind.pick % 10 === 0) return { type: 'submit_move', move: 'a1a1' };
    return { type: 'submit_move', move: legal[kind.pick % legal.length].lan };
  }
  return { type: kind.action };
}

/** One step. Mirrors what game.server.ts does around each request. */
async function run(world: World, s: Step): Promise<World> {
  const { now } = world;
  switch (s.kind) {
    case 'join': {
      const player = PLAYERS[s.player];
      return { ...world, game: join(world.game, player, now), seen: { ...world.seen, [player]: now } };
    }
    case 'act': {
      const player = PLAYERS[s.player];
      const { game } = act(world.game, player, toAction(world, s), now);
      return { ...world, game, seen: { ...world.seen, [player]: now } };
    }
    case 'leave': {
      const seen = { ...world.seen };
      delete seen[PLAYERS[s.player]];
      return { ...world, seen };
    }
    case 'poll': {
      const seen = { ...world.seen };
      for (const s of SEATS) {
        const player = world.game.seats[s].player;
        if (player) seen[player] = now;
      }
      return { ...world, seen };
    }
    case 'clock':
      return { ...world, now: now + s.ms };
    case 'server': {
      let game = vacateStale(world.game, world.seen, now);
      const next = due(game, now);
      if (next === 'start') game = start(game, now);
      if (next === 'compute') {
        game = beginCompute(game, now);
        const choice = await chooseMove(
          game,
          async (fen) => (s.judge + fen.length) % 7,
          () => s.random,
        );
        game = applyMove(game, choice, now);
      }
      return { ...world, game };
    }
  }
}

function checkInvariants(game: Game) {
  // Nobody sits in two seats.
  const seated = SEATS.map((s) => game.seats[s].player).filter(Boolean);
  expect(new Set(seated).size).toBe(seated.length);

  // An empty seat carries no state.
  for (const s of SEATS) {
    const seat = game.seats[s];
    if (!seat.player) expect(seat).toEqual({ player: null, ready: false, selection: null, lockedIn: false });
    if (seat.lockedIn) expect(seat.selection).not.toBeNull();
  }

  // The move list always replays, and whose turn it is matches the phase.
  const chess = position(game.moves);
  if (game.phase === GamePhase.TEAM1_SELECTION || game.phase === GamePhase.TEAM1_COMPUTING) {
    expect(chess.turn()).toBe('w');
  }
  if (game.phase === GamePhase.TEAM2_SELECTION || game.phase === GamePhase.TEAM2_COMPUTING) {
    expect(chess.turn()).toBe('b');
  }

  // A selection is a legal move in the current position.
  const legal = new Set(chess.moves({ verbose: true }).map((m) => m.lan));
  for (const s of SEATS) {
    const sel = game.seats[s].selection;
    if (sel) expect(legal.has(sel)).toBe(true);
  }

  // Phase bookkeeping.
  expect(game.result !== null).toBe(game.phase === GamePhase.COOLDOWN);
  if (game.phase === GamePhase.SETUP) expect(game.moves).toHaveLength(0);
  if (game.phase === GamePhase.TEAM1_SELECTION || game.phase === GamePhase.TEAM2_SELECTION) {
    expect(game.deadline).not.toBeNull();
  }
  if (game.phase === GamePhase.COOLDOWN) {
    expect(chess.isGameOver()).toBe(true);
    expect(game.deadline).toBeNull();
  }
  expect(game.sameMoves.t1 + game.sameMoves.t2 + game.judgedMoves).toBeLessThanOrEqual(game.moves.length);
  expect(game.log.length).toBeLessThanOrEqual(80);
}

/** Half the runs start from a game four players have already started, so play states get explored too. */
async function opening(started: boolean): Promise<World> {
  let world: World = { game: newGame('g', false, T0), now: T0, seen: {} };
  if (!started) return world;
  for (const player of [0, 1, 2, 3]) world = await run(world, { kind: 'join', player });
  for (const player of [0, 1, 2, 3]) world = await run(world, { kind: 'act', player, action: 'ready', pick: 0 });
  return run(world, { kind: 'server', judge: 0, random: 0 });
}

describe('Collaborative Checkmate model', () => {
  it('keeps its invariants under any sequence of player and server steps', async () => {
    const reached = new Set<string>();
    let mostMoves = 0;
    await fc.assert(
      fc.asyncProperty(
        fc.boolean(),
        fc.array(step, { minLength: 1, maxLength: 100, size: 'max' }),
        async (started, steps) => {
          let world = await opening(started);
          checkInvariants(world.game);
          for (const s of steps) {
            world = await run(world, s);
            checkInvariants(world.game);
            reached.add(world.game.phase);
          }
          mostMoves = Math.max(mostMoves, world.game.moves.length);
        },
      ),
      // Each step replays the game with chess.js, so runs are kept few enough for `npm test`.
      { numRuns: 100 },
    );
    // Guard against a generator that never leaves setup, which would pass vacuously.
    expect(reached).toContain(GamePhase.TEAM1_SELECTION);
    expect(reached).toContain(GamePhase.TEAM2_SELECTION);
    expect(mostMoves).toBeGreaterThanOrEqual(6);
  }, 30_000);

  it('reaches play from setup once four seated players ready up', async () => {
    await fc.assert(
      fc.asyncProperty(fc.shuffledSubarray([...PLAYERS], { minLength: 4, maxLength: 4 }), async (four) => {
        let world: World = { game: newGame('g', false, T0), now: T0, seen: {} };
        for (const p of four) world = await run(world, { kind: 'join', player: PLAYERS.indexOf(p) });
        for (const p of four)
          world = await run(world, { kind: 'act', player: PLAYERS.indexOf(p), action: 'ready', pick: 0 });
        world = await run(world, { kind: 'server', judge: 0, random: 0 });
        expect(world.game.phase).toBe(GamePhase.TEAM1_SELECTION);
      }),
    );
  });
});
