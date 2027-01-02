/** Model check of Collaborative Checkmate's rules. Covered by tests/mutations/collaborative-checkmate.mjs (`npm run test:mutations`). */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  act,
  applyMove,
  beginCompute,
  chooseMaiaMove,
  chooseMove,
  due,
  isMaiasTurn,
  join,
  newGame,
  position,
  start,
  vacateStale,
  type Game,
  type MaiaPlayer,
} from '~/features/collaborative-checkmate/lib/rules';
import { GamePhase, SEATS, seatsIn, type PlayerAction } from '~/features/collaborative-checkmate/lib/types';
import { Chess } from 'chess.js';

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
  /** The clock reaches the current turn's deadline, as when nobody locks in. */
  | { kind: 'timeout' }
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
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('timeout' as const) }) },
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

/** What chess.js says about a position. Most steps don't play a move, so this is kept per game so far. */
function describePosition(moves: string[]) {
  const key = moves.join(' ');
  let known = positions.get(key);
  if (!known) {
    const chess = position(moves);
    known = {
      turn: chess.turn(),
      legal: chess.moves({ verbose: true }).map(({ lan, san }) => ({ lan, san })),
      over: chess.isGameOver(),
      checkmate: chess.isCheckmate(),
    };
    positions.set(key, known);
  }
  return known;
}
const positions = new Map<
  string,
  { turn: 'w' | 'b'; legal: { lan: string; san: string }[]; over: boolean; checkmate: boolean }
>();

function toAction(world: World, kind: Extract<Step, { kind: 'act' }>): PlayerAction {
  if (kind.action === 'take_seat') return { type: 'take_seat', seat: SEATS[kind.pick % SEATS.length] };
  if (kind.action === 'submit_move') {
    // Mostly legal moves, sometimes an illegal one to exercise the rejection.
    const { legal } = describePosition(world.game.moves);
    if (!legal.length || kind.pick % 10 === 0) return { type: 'submit_move', move: 'a1a1' };
    // Sometimes a mating move when there is one, so games reach their end.
    const mate = kind.pick % 10 === 1 ? legal.find((m) => m.san.endsWith('#')) : undefined;
    return { type: 'submit_move', move: (mate ?? legal[kind.pick % legal.length]).lan };
  }
  return { type: kind.action };
}

/** Plays any legal move, but often fails or answers with an illegal one. */
function fakeMaia({ judge, random }: Extract<Step, { kind: 'server' }>): MaiaPlayer {
  return async (fen) => {
    if (judge % 5 === 0) throw new Error('Maia is down');
    if (Math.abs(judge) % 5 === 1) return 'a1a1';
    const legal = new Chess(fen).moves({ verbose: true });
    return legal[Math.floor(random * legal.length)].lan;
  };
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
    case 'timeout':
      return { ...world, now: Math.max(now, world.game.deadline ?? now) };
    case 'server': {
      let game = vacateStale(world.game, world.seen, now);
      const next = due(game, now);
      if (next === 'start') game = start(game, now);
      if (next === 'compute') {
        game = beginCompute(game, now);
        const random = () => s.random;
        const choice = isMaiasTurn(game)
          ? await chooseMaiaMove(game, fakeMaia(s), random)
          : await chooseMove(game, async (fen) => (s.judge + fen.length) % 7, random);
        game = applyMove(game, choice, now);
      }
      return { ...world, game };
    }
  }
}

function checkInvariants(game: Game) {
  const seated = SEATS.map((s) => game.seats[s].player).filter(Boolean);
  expect(new Set(seated).size).toBe(seated.length);

  for (const s of SEATS) {
    const seat = game.seats[s];
    if (!seat.player) expect(seat).toEqual({ player: null, ready: false, selection: null, lockedIn: false });
    if (seat.lockedIn) expect(seat.selection).not.toBeNull();
  }

  // Against Maia, nobody sits with Black, and its turn has no clock.
  if (game.elo) for (const s of ['t2p1', 't2p2'] as const) expect(game.seats[s].player).toBeNull();
  if (game.elo && game.phase === GamePhase.TEAM2_SELECTION) expect(game.deadline).toBeNull();

  const { turn, legal, over, checkmate } = describePosition(game.moves);
  if (game.phase === GamePhase.TEAM1_SELECTION || game.phase === GamePhase.TEAM1_COMPUTING) {
    expect(turn).toBe('w');
  }
  if (game.phase === GamePhase.TEAM2_SELECTION || game.phase === GamePhase.TEAM2_COMPUTING) {
    expect(turn).toBe('b');
  }

  for (const s of SEATS) {
    const sel = game.seats[s].selection;
    if (sel) expect(legal.some((m) => m.lan === sel)).toBe(true);
  }

  const moving =
    game.phase === GamePhase.TEAM1_SELECTION || game.phase === GamePhase.TEAM1_COMPUTING
      ? 't1'
      : game.phase === GamePhase.TEAM2_SELECTION || game.phase === GamePhase.TEAM2_COMPUTING
        ? 't2'
        : null;
  for (const s of SEATS) {
    if (!s.startsWith(moving ?? '-')) expect(game.seats[s].selection, `${s} holds a pick out of turn`).toBeNull();
  }

  // Phase bookkeeping.
  expect(game.result !== null).toBe(game.phase === GamePhase.COOLDOWN);
  if (game.phase === GamePhase.SETUP) expect(game.moves).toHaveLength(0);
  if (game.phase === GamePhase.TEAM1_SELECTION || (game.phase === GamePhase.TEAM2_SELECTION && !game.elo)) {
    expect(game.deadline).not.toBeNull();
  }
  if (game.phase === GamePhase.COOLDOWN) {
    expect(over).toBe(true);
    expect(game.result!.winner).toBe(checkmate ? (turn === 'b' ? 'white' : 'black') : null);
    expect(game.deadline).toBeNull();
  }
  expect(game.sameMoves.t1 + game.sameMoves.t2 + game.judgedMoves).toBeLessThanOrEqual(game.moves.length);
  expect(game.log.length).toBeLessThanOrEqual(80);
}

/** Promises about what one step may change, checked against the state before it. */
function checkTransition(before: World, after: World, s: Step) {
  const [prev, next] = [before.game, after.game];

  expect(next.elo).toBe(prev.elo);

  // Play starts only with every seat filled and ready.
  if (prev.phase === GamePhase.SETUP && next.phase !== GamePhase.SETUP) {
    for (const seat of seatsIn(next)) expect(next.seats[seat], `${seat} at the start`).toMatchObject({ ready: true });
    for (const seat of seatsIn(next)) expect(next.seats[seat].player, `${seat} at the start`).not.toBeNull();
  }

  // Once started, a player who is ready stays ready (until they leave).
  if (prev.phase !== GamePhase.SETUP) {
    for (const seat of SEATS) {
      const [a, b] = [prev.seats[seat], next.seats[seat]];
      if (a.player && a.player === b.player && a.ready)
        expect(b.ready, `${a.player} un-readied after the start`).toBe(true);
    }
  }

  if (s.kind !== 'act') return;
  const player = PLAYERS[s.player];

  // A ready player can't move to another seat.
  const seatBefore = SEATS.find((seat) => prev.seats[seat].player === player);
  if (seatBefore && prev.seats[seatBefore].ready) {
    expect(next.seats[seatBefore].player, `${player} left a seat they were ready in`).toBe(player);
  }

  // Once the clock has run out, no player action changes a pick or a lock-in.
  if (prev.deadline !== null && before.now >= prev.deadline) {
    for (const seat of SEATS) {
      expect(
        { selection: next.seats[seat].selection, lockedIn: next.seats[seat].lockedIn },
        `${seat} changed its pick after time ran out`,
      ).toEqual({ selection: prev.seats[seat].selection, lockedIn: prev.seats[seat].lockedIn });
    }
  }
}

type Opening = 'setup' | 'started' | 'mate-in-one';

/**
 * Runs start from an empty table, a started game (so play states get
 * explored), or mate in one (so games end), for four players or two against Maia.
 */
async function opening(kind: Opening, elo: number | null): Promise<World> {
  let world: World = { game: newGame('g', false, elo, T0), now: T0, seen: {} };
  const players = elo ? [0, 1] : [0, 1, 2, 3];
  if (kind === 'setup') return world;
  for (const player of players) world = await run(world, { kind: 'join', player });
  for (const player of players) world = await run(world, { kind: 'act', player, action: 'ready', pick: 0 });
  world = await run(world, { kind: 'server', judge: 0, random: 0 });
  if (kind === 'started') return world;
  // 1. f3 e5 2. g4, and both Black players have locked in Qh4#: the next
  // server step ends the game, unless the steps before it get in the way.
  const mating = { selection: elo ? 'd1h5' : 'd8h4', lockedIn: true };
  const { seats } = world.game;
  if (elo) {
    // 1. e4 g5 2. d4 f6, and the team has locked in Qh5#.
    const moves = ['e2e4', 'g7g5', 'd2d4', 'f7f6'];
    const mates = { t1p1: { ...seats.t1p1, ...mating }, t1p2: { ...seats.t1p2, ...mating } };
    return { ...world, game: { ...world.game, moves, seats: { ...seats, ...mates } } };
  }
  return {
    ...world,
    game: {
      ...world.game,
      moves: ['f2f3', 'e7e5', 'g2g4'],
      phase: GamePhase.TEAM2_SELECTION,
      seats: { ...seats, t2p1: { ...seats.t2p1, ...mating }, t2p2: { ...seats.t2p2, ...mating } },
    },
  };
}

describe('Collaborative Checkmate model', () => {
  it('keeps its invariants under any sequence of player and server steps', async () => {
    const reached = new Set<string>();
    let mostMoves = 0;
    let maiaMoves = 0;
    await fc.assert(
      fc.asyncProperty(
        // Most runs start mid-game: that is where moves, turns and clocks interact.
        fc.oneof(
          { weight: 1, arbitrary: fc.constant<Opening>('setup') },
          { weight: 3, arbitrary: fc.constant<Opening>('started') },
          { weight: 1, arbitrary: fc.constant<Opening>('mate-in-one') },
        ),
        fc.constantFrom(null, null, 1500),
        fc.array(step, { minLength: 1, maxLength: 100, size: 'max' }),
        async (start, elo, steps) => {
          let world = await opening(start, elo);
          checkInvariants(world.game);
          for (const s of steps) {
            const before = world;
            world = await run(world, s);
            checkInvariants(world.game);
            checkTransition(before, world, s);
            reached.add(world.game.phase);
            if (isMaiasTurn(before.game) && world.game.moves.length > before.game.moves.length) maiaMoves++;
          }
          mostMoves = Math.max(mostMoves, world.game.moves.length);
        },
      ),
      // Each step replays the game with chess.js, so runs are kept few enough for `npm test`.
      { numRuns: 200 },
    );
    // Guard against a generator that never leaves setup or never finishes a game,
    // which would pass vacuously.
    expect(reached).toContain(GamePhase.TEAM1_SELECTION);
    expect(reached).toContain(GamePhase.TEAM2_SELECTION);
    expect(reached).toContain(GamePhase.COOLDOWN);
    expect(mostMoves).toBeGreaterThanOrEqual(6);
    expect(maiaMoves).toBeGreaterThan(0);
  }, 60_000);

  it('reaches play from setup once four seated players ready up', async () => {
    await fc.assert(
      fc.asyncProperty(fc.shuffledSubarray([...PLAYERS], { minLength: 4, maxLength: 4 }), async (four) => {
        let world: World = { game: newGame('g', false, null, T0), now: T0, seen: {} };
        for (const p of four) world = await run(world, { kind: 'join', player: PLAYERS.indexOf(p) });
        for (const p of four)
          world = await run(world, { kind: 'act', player: PLAYERS.indexOf(p), action: 'ready', pick: 0 });
        world = await run(world, { kind: 'server', judge: 0, random: 0 });
        expect(world.game.phase).toBe(GamePhase.TEAM1_SELECTION);
      }),
    );
  });
});
