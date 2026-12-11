import { describe, expect, it, vi } from 'vitest';
import { Chess } from 'chess.js';
import { buildRepertoire, parsePgn, positionKey } from '~/utils/openingBlitz/pgnTree';
import { buildIndex, sprintStart } from '~/utils/openingBlitz/scheduler';
import {
  afterLine,
  calledOutOfBook,
  endRun,
  graded,
  newRun,
  opponentDeviated,
  opponentMoved,
  playerMoved,
  runResult,
  startLine,
  timedOut,
  wantsDeviation,
  type RunOptions,
  type RunState,
} from '~/utils/openingBlitz/run';
import { OPPONENT_ANIMATION_MS, type PositionKey, type Repertoire } from '~/utils/openingBlitz/types';

const rep: Repertoire = buildRepertoire(
  parsePgn('1. e4 e5 (1... c5 2. Nf3 {Open Sicilian} d6 3. d4) 2. Nf3 (2. Bc4) 2... Nc6 3. Bb5 a6 4. Ba4 *'),
  { name: 'test', side: 'white', source: 'pgn', id: 'r' },
);
const index = buildIndex(rep, null);
const timed: RunOptions = { timed: true, clockMs: 5000, maxPlayerMoves: 6 };

function keyAfter(sans: string[]): PositionKey {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  return positionKey(chess.fen());
}

function edge(sans: string[], san: string) {
  return rep.nodes[keyAfter(sans)].edges.find((e) => e.san === san)!;
}

/** A sprint toward the position after `sans`, with its opening move played. */
function sprintTo(sans: string[], opts = timed, now = 0): RunState {
  const from = sprintStart(index, keyAfter(sans));
  let s = startLine(newRun({}), rep, { ...from, label: 'x', deviateAt: null }, opts, now);
  expect(s.status).toBe('opponent');
  s = opponentMoved(s, rep, { uci: from.forced!.uci, san: from.forced!.san, nextKey: from.forced!.key }, opts, now);
  return s;
}

const play = (s: RunState, uci: string, san: string, now = 1000) => playerMoved(s, rep, { uci, san }, timed, now);

describe('a line', () => {
  it('plays the opening move, then starts the clock once it has animated', () => {
    const s = sprintTo(['e4', 'c5']);
    expect(s.status).toBe('player');
    expect(s.clockStart).toBe(OPPONENT_ANIMATION_MS);
    expect(s.deadline).toBe(OPPONENT_ANIMATION_MS + 5000);
    expect(s.line.moves.map((m) => `${m.by}:${m.san}`)).toEqual(['prefix:e4', 'opponent:c5']);
  });

  it('scores a book move and hands the turn to the opponent', () => {
    const s = play(sprintTo(['e4', 'c5']), 'g1f3', 'Nf3', 1180);
    expect(s).toMatchObject({ status: 'opponent', score: 1, streak: 1, correct: 1, attempts: 1 });
    expect(s.moveTimes).toEqual([1000]);
    expect(s.feedback).toMatchObject({ tone: 'good', text: 'Correct', comment: 'Open Sicilian' });
    expect(s.stats[keyAfter(['e4', 'c5'])]).toEqual({ seen: 1, missed: 0, avgMs: 1000 });
    expect(s.seenThisRun.has(keyAfter(['e4', 'c5']))).toBe(true);
  });

  it('accepts any of the repertoire’s moves', () => {
    const base = sprintTo(['e4', 'e5']);
    expect(play(base, 'g1f3', 'Nf3').score).toBe(1);
    expect(play(base, 'f1c4', 'Bc4').score).toBe(1);
  });

  it('ends at the end of the line', () => {
    let s = play(sprintTo(['e4', 'c5']), 'g1f3', 'Nf3');
    s = opponentMoved(s, rep, edge(['e4', 'c5', 'Nf3'], 'd6'), timed, 2000);
    s = play(s, 'd2d4', 'd4', 3000);
    expect(s).toMatchObject({ status: 'between', score: 2, linesCompleted: 1, deadline: null });
  });

  it('stops a sprint after its player-move cap', () => {
    const s = playerMoved(
      sprintTo(['e4', 'e5']),
      rep,
      { uci: 'g1f3', san: 'Nf3' },
      { ...timed, maxPlayerMoves: 1 },
      1000,
    );
    expect(s.status).toBe('between');
  });

  it('starts on the clock when the player moves first', () => {
    const s = startLine(newRun({}), rep, { key: rep.rootKey, path: [], label: '', deviateAt: null }, timed, 100);
    expect(s.status).toBe('player');
    expect(s.deadline).toBeGreaterThan(5100);
  });
});

describe('misses and strikes', () => {
  it('costs a strike for a legal non-book move, then reveals the book move', () => {
    const before = sprintTo(['e4', 'c5']);
    const s = play(before, 'b1c3', 'Nc3');
    expect(s).toMatchObject({ status: 'revealed', strikes: 1, streak: 0, attempts: 1, score: 0, deadline: null });
    expect(s.resetKey).toBe(before.resetKey + 1);
    expect(s.hint).toEqual(['g1f3']);
    expect(s.feedback?.text).toBe('Missed — try Nf3');
    expect(s.misses).toEqual([
      expect.objectContaining({ played: 'Nc3', book: ['Nf3'], line: '1. e4 c5', inBook: true }),
    ]);
    expect(s.stats[keyAfter(['e4', 'c5'])]).toMatchObject({ seen: 1, missed: 1 });

    // Another wrong move while revealed: no second strike.
    const again = play(s, 'b1c3', 'Nc3');
    expect(again.strikes).toBe(1);
    // Playing the revealed move goes on, without points.
    const on = play(s, 'g1f3', 'Nf3');
    expect(on).toMatchObject({ status: 'opponent', score: 0, strikes: 1 });
  });

  it('costs a strike when the clock runs out', () => {
    const s = timedOut(sprintTo(['e4', 'e5']), rep);
    expect(s).toMatchObject({ status: 'revealed', strikes: 1 });
    expect(s.feedback?.text).toBe('Time — try Nf3 or Bc4');
    expect(s.misses[0].played).toBe('Time');
  });

  it('shows the answer on the third strike, then ends the run once it is played', () => {
    let s = sprintTo(['e4', 'e5']);
    s = { ...s, strikes: 2 };
    s = play(s, 'd2d4', 'd4');
    expect(s).toMatchObject({ status: 'revealed', strikes: 3, struckOut: true });
    expect(s.hint).toEqual(['g1f3', 'f1c4']);
    expect(runResult(s).misses).toHaveLength(1);

    // Another wrong move: still revealed, no fourth strike.
    s = play(s, 'd2d4', 'd4');
    expect(s).toMatchObject({ status: 'revealed', strikes: 3 });

    // The book move: no points, a pause, then the end instead of a new line.
    s = play(s, 'g1f3', 'Nf3');
    expect(s).toMatchObject({ status: 'between', score: 0, struckOut: true });
    const next = vi.fn((x: RunState) => x);
    expect(afterLine(s, next)).toMatchObject({ status: 'over', struckOut: true });
    expect(next).not.toHaveBeenCalled();
  });

  it('goes to the next line after the pause while strikes remain', () => {
    const s = { ...sprintTo(['e4', 'e5']), status: 'between' as const };
    const next = vi.fn((x: RunState) => ({ ...x, status: 'opponent' as const }));
    expect(afterLine(s, next).status).toBe('opponent');
    expect(next).toHaveBeenCalledOnce();
  });

  it('counts a miss but no strike when untimed', () => {
    const untimed = { ...timed, timed: false };
    const s = sprintTo(['e4', 'e5'], untimed);
    expect(s.deadline).toBeNull();
    const missed = playerMoved(s, rep, { uci: 'd2d4', san: 'd4' }, untimed, 0);
    expect(missed).toMatchObject({ status: 'revealed', strikes: 0, attempts: 1 });
    expect(missed.misses).toHaveLength(1);
  });

  it('ends a run early on End run', () => {
    expect(endRun(sprintTo(['e4', 'e5']))).toMatchObject({ status: 'over', struckOut: false, deadline: null });
  });
});

describe('out of book', () => {
  it('only tries a deviation once some moves are on the board', () => {
    const s = sprintTo(['e4', 'e5']);
    expect(wantsDeviation({ ...s.line, deviateAt: 0 })).toBe(true);
    expect(wantsDeviation({ ...s.line, deviateAt: null })).toBe(false);
    expect(wantsDeviation({ ...s.line, deviateAt: 0, moves: [] })).toBe(false);
    expect(wantsDeviation({ ...s.line, deviateAt: 3 })).toBe(false);
  });

  it('pays 2 for calling a real deviation', () => {
    let s = play(sprintTo(['e4', 'e5']), 'g1f3', 'Nf3');
    s = opponentDeviated(s, 'd7d6', timed, 2000);
    expect(s).toMatchObject({ status: 'deviation', deadline: 2000 + OPPONENT_ANIMATION_MS + 5000 });
    expect(s.line.key).toBeNull();
    const called = calledOutOfBook(s, rep);
    expect(called).toMatchObject({ status: 'between', score: 3, streak: 2 });
    expect(called.feedback?.text).toBe('Out of book: d6 +2');
  });

  it('costs a strike to call it while still in book', () => {
    const s = calledOutOfBook(sprintTo(['e4', 'e5']), rep);
    expect(s).toMatchObject({ status: 'revealed', strikes: 1 });
    expect(s.feedback?.text).toBe('Still in book — try Nf3 or Bc4');
  });

  it('grades a reply to a deviation with Stockfish', () => {
    let s = play(sprintTo(['e4', 'e5']), 'g1f3', 'Nf3');
    s = opponentDeviated(s, 'd7d6', timed, 2000);
    s = playerMoved(s, rep, { uci: 'd2d4', san: 'd4' }, timed, 3000);
    expect(s).toMatchObject({ status: 'grading', deadline: null });
    expect(s.line.reply).toEqual({ uci: 'd2d4', san: 'd4' });

    const good = graded(s, { verdict: 'good', best: 'd2d4', loss: 0 });
    expect(good).toMatchObject({ status: 'between', score: 2 });
    expect(good.feedback?.text).toBe('Good off-book move +1');

    const bad = graded(s, { verdict: 'blunder', best: 'd2d4', loss: 12 });
    expect(bad).toMatchObject({ status: 'between', strikes: 1, score: 1 });
    expect(bad.misses[0]).toMatchObject({ played: 'd4', book: ['d4'], inBook: false, line: '1. e4 e5 2. Nf3 d6' });
  });

  it('costs a strike to run out of time after a deviation', () => {
    let s = play(sprintTo(['e4', 'e5']), 'g1f3', 'Nf3');
    s = opponentDeviated(s, 'd7d6', timed, 2000);
    expect(timedOut(s, rep)).toMatchObject({ status: 'between', strikes: 1 });
  });
});
