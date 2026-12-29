import { describe, it, expect } from 'vitest';
import {
  act,
  applyMove,
  beginCompute,
  chooseMaiaMove,
  chooseMove,
  due,
  isOpen,
  join,
  newGame,
  publicView,
  start,
  teamReady,
  vacateStale,
  type Game,
} from '~/utils/collaborativeCheckmate/rules';
import { GamePhase, SEAT_TIMEOUT_MS, SELECTION_MS } from '~/utils/collaborativeCheckmate/types';

const T = 1_000_000;

/** Four players seated in order: t1p1=ann, t1p2=bo, t2p1=cy, t2p2=di. */
function startedGame(): Game {
  let g = newGame('g1', false, null, T);
  for (const p of ['ann', 'bo', 'cy', 'di']) g = join(g, p, T);
  for (const p of ['ann', 'bo', 'cy', 'di']) g = act(g, p, { type: 'ready' }, T).game;
  return start(g, T);
}

function submit(g: Game, player: string, move: string, now = T + 1000): Game {
  const r = act(g, player, { type: 'submit_move', move }, now);
  expect(r.error).toBeUndefined();
  return r.game;
}

describe('seats', () => {
  it('seats newcomers in order and lets a fifth player watch', () => {
    let g = newGame('g1', false, null, T);
    for (const p of ['ann', 'bo', 'cy', 'di', 'ed']) g = join(g, p, T);
    expect([g.seats.t1p1.player, g.seats.t1p2.player, g.seats.t2p1.player, g.seats.t2p2.player]).toEqual([
      'ann',
      'bo',
      'cy',
      'di',
    ]);
    expect(join(g, 'ann', T)).toBe(g);
  });

  it('moves a player to a free seat, but not a taken one or after readying', () => {
    let g = join(join(newGame('g1', false, null, T), 'ann', T), 'bo', T);
    g = act(g, 'ann', { type: 'take_seat', seat: 't2p2' }, T).game;
    expect(g.seats.t1p1.player).toBeNull();
    expect(g.seats.t2p2.player).toBe('ann');
    expect(act(g, 'bo', { type: 'take_seat', seat: 't2p2' }, T).error).toMatch(/taken/);
    g = act(g, 'ann', { type: 'ready' }, T).game;
    expect(act(g, 'ann', { type: 'take_seat', seat: 't1p1' }, T).error).toMatch(/readying/);
  });

  it('starts once all four are seated and ready, and then can’t be un-readied', () => {
    let g = newGame('g1', false, null, T);
    for (const p of ['ann', 'bo', 'cy', 'di']) g = join(g, p, T);
    for (const p of ['ann', 'bo', 'cy']) g = act(g, p, { type: 'ready' }, T).game;
    expect(due(g, T)).toBeNull();
    g = act(g, 'di', { type: 'ready' }, T).game;
    expect(due(g, T)).toBe('start');
    g = start(g, T);
    expect(g.phase).toBe(GamePhase.TEAM1_SELECTION);
    expect(g.deadline).toBe(T + SELECTION_MS);
    expect(act(g, 'ann', { type: 'not_ready' }, T).error).toMatch(/started/);
  });

  it('frees the seat of a player who stopped polling', () => {
    const g = startedGame();
    const now = T + SEAT_TIMEOUT_MS + 1;
    const seen = { ann: now - 1000, bo: T, cy: now, di: now };
    const after = vacateStale(g, seen, now);
    expect(after.seats.t1p1.player).toBe('ann');
    expect(after.seats.t1p2.player).toBeNull();
    expect(after.log.at(-1)?.message).toBe('bo left');
    expect(vacateStale(g, { ann: now, bo: now, cy: now, di: now }, now)).toBe(g);
  });
});

describe('choosing moves', () => {
  it('takes only legal moves, from the team whose turn it is, before the deadline', () => {
    const g = startedGame();
    expect(act(g, 'cy', { type: 'submit_move', move: 'e7e5' }, T).error).toMatch(/turn/);
    expect(act(g, 'ann', { type: 'submit_move', move: 'e2e5' }, T).error).toMatch(/legal/);
    expect(act(g, 'ann', { type: 'submit_move', move: 'e2e4' }, T + SELECTION_MS).error).toMatch(/Time/);
    const after = submit(g, 'ann', 'e2e4');
    expect(after.seats.t1p1.selection).toBe('e2e4');
    expect(submit(after, 'ann', 'd2d4').log.length).toBe(after.log.length);
  });

  it('needs a move before locking in, and ends the turn early once the team has locked in', () => {
    let g = startedGame();
    expect(act(g, 'ann', { type: 'lock_in' }, T).error).toMatch(/Pick/);
    g = act(submit(g, 'ann', 'e2e4'), 'ann', { type: 'lock_in' }, T).game;
    expect(teamReady(g, 1)).toBe(false);
    expect(due(g, T + 1000)).toBeNull();
    g = act(submit(g, 'bo', 'd2d4'), 'bo', { type: 'lock_in' }, T).game;
    expect(due(g, T + 1000)).toBe('compute');
  });

  it('counts an empty seat as locked in, and ends the turn at the deadline regardless', () => {
    let g = startedGame();
    g = { ...g, seats: { ...g.seats, t1p2: { player: null, ready: false, selection: null, lockedIn: false } } };
    g = act(submit(g, 'ann', 'e2e4'), 'ann', { type: 'lock_in' }, T).game;
    expect(due(g, T + 1000)).toBe('compute');
    expect(due(startedGame(), T + SELECTION_MS)).toBe('compute');
  });

  it('plays an agreed move without asking the engine', async () => {
    const g = submit(submit(startedGame(), 'ann', 'e2e4'), 'bo', 'e2e4');
    const choice = await chooseMove(g, () => Promise.reject(new Error('not called')));
    expect(choice).toEqual({ uci: 'e2e4', how: 'unanimous', by: ['ann', 'bo'] });
  });

  it('asks the engine when teammates disagree, and plays the stronger move', async () => {
    const g = submit(submit(startedGame(), 'ann', 'f2f3'), 'bo', 'e2e4');
    // The fake judge likes e4 (pawn on e4 in the FEN) and dislikes f3.
    const judge = async (fen: string) => (fen.includes('4P3') ? 30 : -50);
    const choice = await chooseMove(g, judge);
    expect(choice).toEqual({ uci: 'e2e4', how: 'engine', by: ['bo'], over: { uci: 'f2f3', by: 'ann' } });
  });

  it('gives a tie to the second seat and falls back to the first if the engine fails', async () => {
    const g = submit(submit(startedGame(), 'ann', 'd2d4'), 'bo', 'e2e4');
    expect((await chooseMove(g, async () => 0)).by).toEqual(['bo']);
    expect(await chooseMove(g, () => Promise.reject(new Error('timeout')))).toEqual({
      uci: 'd2d4',
      how: 'single',
      by: ['ann'],
    });
  });

  it('plays the only move in, or a random legal one if nobody chose', async () => {
    const one = submit(startedGame(), 'bo', 'g1f3');
    expect(await chooseMove(one, async () => 0)).toEqual({ uci: 'g1f3', how: 'single', by: ['bo'] });
    const none = await chooseMove(
      startedGame(),
      async () => 0,
      () => 0,
    );
    expect(none.how).toBe('random');
    expect(none.by).toEqual([]);
  });
});

describe('playing a move', () => {
  it('hands the turn to the other team with a fresh clock and clears selections', async () => {
    const g = beginCompute(submit(submit(startedGame(), 'ann', 'e2e4'), 'bo', 'e2e4'), T + 2000);
    expect(g.phase).toBe(GamePhase.TEAM1_COMPUTING);
    const after = applyMove(g, await chooseMove(g, async () => 0), T + 3000);
    expect(after.moves).toEqual(['e2e4']);
    expect(after.phase).toBe(GamePhase.TEAM2_SELECTION);
    expect(after.deadline).toBe(T + 3000 + SELECTION_MS);
    expect(after.sameMoves).toEqual({ t1: 1, t2: 0 });
    expect(after.seats.t1p1.selection).toBeNull();
    expect(after.log.at(-1)?.message).toBe('White agreed: e4');
  });

  it('names both moves when the engine chose', () => {
    const g = beginCompute(startedGame(), T);
    const after = applyMove(g, { uci: 'e2e4', how: 'engine', by: ['bo'], over: { uci: 'f2f3', by: 'ann' } }, T);
    expect(after.log.at(-1)).toMatchObject({ type: 'engine', message: 'Engine chose bo’s e4 over ann’s f3' });
    expect(after.judgedMoves).toBe(1);
  });

  it('ends the game on checkmate with the winner', () => {
    let g = startedGame();
    // Fool's mate: 1. f3 e5 2. g4 Qh4#
    for (const uci of ['f2f3', 'e7e5', 'g2g4']) g = applyMove(beginCompute(g, T), { uci, how: 'single', by: ['x'] }, T);
    g = applyMove(beginCompute(g, T), { uci: 'd8h4', how: 'unanimous', by: ['cy', 'di'] }, T);
    expect(g.phase).toBe(GamePhase.COOLDOWN);
    expect(g.result).toEqual({ winner: 'black', reason: 'checkmate' });
    expect(g.deadline).toBeNull();
    expect(g.log.at(-1)?.message).toMatch(/^Checkmate! Black wins/);
    expect(due(g, T + 60_000)).toBeNull();
  });

  it('redoes a computation that never finished', () => {
    const g = beginCompute(startedGame(), T);
    expect(due(g, T + 5000)).toBeNull();
    expect(due(g, T + 21_000)).toBe('compute');
  });
});

describe('what players see', () => {
  it('shows your own move but only that a teammate has one', () => {
    const g = submit(submit(startedGame(), 'ann', 'e2e4'), 'bo', 'd2d4');
    const view = publicView(g, 'ann', T);
    expect(view.yourSeat).toBe('t1p1');
    expect(view.yourSelection).toBe('e2e4');
    expect(view.seats.t1p2).toEqual({ player: 'bo', ready: true, submitted: true, lockedIn: false });
    expect(JSON.stringify(view)).not.toContain('d2d4');
    expect(publicView(g, 'cy', T).yourSelection).toBeNull();
  });

  it('lists only public games in setup with a free seat, for 20 minutes', () => {
    const g = join(newGame('g1', false, null, T), 'ann', T);
    expect(isOpen(g, T, 20 * 60_000)).toBe(true);
    expect(isOpen(newGame('g2', true, null, T), T, 20 * 60_000)).toBe(false);
    expect(isOpen(g, T + 20 * 60_000, 20 * 60_000)).toBe(false);
    expect(isOpen(startedGame(), T, 20 * 60_000)).toBe(false);
  });
});

describe('edge cases', () => {
  function play(g: Game, moves: string[]): Game {
    for (const uci of moves) g = applyMove(beginCompute(g, T), { uci, how: 'single', by: ['x'] }, T);
    return g;
  }

  it('takes a promotion only with the piece named', () => {
    // 1. h4 g5 2. hxg5 Nf6 3. gxf6 h6 4. fxe7 h5: White's pawn on e7 can take the queen on d8.
    const g = play(startedGame(), ['h2h4', 'g7g5', 'h4g5', 'g8f6', 'g5f6', 'h7h6', 'f6e7', 'h6h5']);
    expect(act(g, 'ann', { type: 'submit_move', move: 'e7d8' }, T).error).toMatch(/legal/);
    const after = act(g, 'ann', { type: 'submit_move', move: 'e7d8q' }, T).game;
    expect(after.seats.t1p1.selection).toBe('e7d8q');
    expect(applyMove(beginCompute(after, T), { uci: 'e7d8q', how: 'single', by: ['ann'] }, T).log.at(-1)?.message).toBe(
      'White plays ann’s exd8=Q+',
    );
  });

  it('ends in a draw on threefold repetition', () => {
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    const g = play(startedGame(), [...shuffle, ...shuffle]);
    expect(g.phase).toBe(GamePhase.COOLDOWN);
    expect(g.result).toEqual({ winner: null, reason: 'draw' });
  });

  it('lets someone who joins a freed seat mid-game play right away', () => {
    const later = T + SEAT_TIMEOUT_MS + 1;
    let g = vacateStale(startedGame(), { ann: later, cy: later, di: later }, later); // bo went quiet
    g = join(g, 'eve', T);
    expect(g.seats.t1p2).toMatchObject({ player: 'eve', ready: false });
    g = submit(g, 'eve', 'e2e4');
    expect(g.seats.t1p2).toMatchObject({ ready: true, selection: 'e2e4' });
  });

  it('refuses moves while a turn is being decided, and from spectators', () => {
    const computing = beginCompute(submit(startedGame(), 'ann', 'e2e4'), T);
    expect(act(computing, 'bo', { type: 'submit_move', move: 'd2d4' }, T).error).toMatch(/turn/);
    expect(act(computing, 'ann', { type: 'lock_in' }, T).error).toMatch(/turn/);
    expect(act(startedGame(), 'zed', { type: 'submit_move', move: 'e2e4' }, T).error).toMatch(/seat/);
    expect(act(startedGame(), 'zed', { type: 'ready' }, T).error).toMatch(/seat/);
  });
});

describe('two players against Maia', () => {
  /** ann and bo play White; Maia, rated 1900, plays Black. */
  function maiaGame(): Game {
    let g = join(join(newGame('g1', false, 1900, T), 'ann', T), 'bo', T);
    for (const p of ['ann', 'bo']) g = act(g, p, { type: 'ready' }, T).game;
    return start(g, T);
  }
  const afterE4 = () => applyMove(beginCompute(maiaGame(), T), { uci: 'e2e4', how: 'single', by: ['ann'] }, T);
  const play = (moves: string[]) =>
    moves.reduce((g, uci) => applyMove(beginCompute(g, T), { uci, how: 'single', by: ['x'] }, T), maiaGame());

  it('seats two, starts when both are ready, and keeps Black’s seats empty', () => {
    let g = join(newGame('g1', false, 1900, T), 'ann', T);
    expect(isOpen(g, T, 20 * 60_000)).toBe(true);
    expect(act(g, 'ann', { type: 'take_seat', seat: 't2p1' }, T).error).toMatch(/No such seat/);
    g = act(g, 'ann', { type: 'ready' }, T).game;
    expect(due(g, T)).toBeNull();
    g = join(g, 'bo', T);
    expect(isOpen(g, T, 20 * 60_000)).toBe(false);
    expect(join(g, 'cy', T)).toBe(g);
    g = act(g, 'bo', { type: 'ready' }, T).game;
    expect(due(g, T)).toBe('start');
    expect(publicView(g, 'cy', T)).toMatchObject({ elo: 1900, yourSeat: null });
  });

  it('gives Maia the turn at once and without a clock, then the team a fresh one', async () => {
    const maias = afterE4();
    expect(maias).toMatchObject({ phase: GamePhase.TEAM2_SELECTION, deadline: null });
    expect(due(maias, T)).toBe('compute');
    const thinking = beginCompute(maias, T);
    expect(due(thinking, T + 5000)).toBeNull();
    expect(due(thinking, T + 21_000)).toBe('compute');

    const asked: [string, number][] = [];
    const choice = await chooseMaiaMove(thinking, async (fen, elo) => {
      asked.push([fen, elo]);
      return 'c7c5';
    });
    expect(asked).toEqual([['rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 1900]]);
    const after = applyMove(thinking, choice, T + 1000);
    expect(after).toMatchObject({ phase: GamePhase.TEAM1_SELECTION, deadline: T + 1000 + SELECTION_MS });
    expect(after.log.at(-1)?.message).toBe('Maia: c5');
  });

  it('retries Maia once, then plays a random legal move and says so', async () => {
    const g = beginCompute(afterE4(), T);
    let calls = 0;
    const flaky = async () => {
      if (++calls === 1) throw new Error('download failed');
      return 'e7e5';
    };
    expect(await chooseMaiaMove(g, flaky)).toEqual({ uci: 'e7e5', how: 'maia', by: [] });

    for (const broken of [() => Promise.reject(new Error('down')), async () => 'e2e4']) {
      const choice = await chooseMaiaMove(g, broken, () => 0);
      expect(choice.how).toBe('random');
      expect(applyMove(g, choice, T).log.at(-1)?.message).toMatch(/^Maia didn’t answer, so a random /);
    }
  });

  it.each([
    // Fool's mate, and 1. e4 g5 2. d4 f6 3. Qh5#
    { moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'], winner: 'black', says: 'Maia wins. Teammates agreed on 0 of 2 moves.' },
    {
      moves: ['e2e4', 'g7g5', 'd2d4', 'f7f6', 'd1h5'],
      winner: 'white',
      says: 'White wins. Teammates agreed on 0 of 3 moves.',
    },
  ])('ends on checkmate: $says', ({ moves, winner, says }) => {
    const g = play(moves);
    expect(g).toMatchObject({ phase: GamePhase.COOLDOWN, result: { winner, reason: 'checkmate' }, deadline: null });
    expect(g.log.at(-1)?.message).toBe(`Checkmate! ${says}`);
  });
});
