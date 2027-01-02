import { describe, expect, it, vi } from 'vitest';
import { Chess } from 'chess.js';
import { buildRepertoire, parsePgn, positionKey } from '~/features/opening-blitz/lib/pgn-tree';
import { buildIndex, pathTo } from '~/features/opening-blitz/lib/scheduler';
import { multiplier } from '~/features/opening-blitz/lib/scoring';
import {
  afterLine,
  endRun,
  newRun,
  opponentMoved,
  playerMoved,
  runResult,
  startLine,
  timedOut,
  type RunOptions,
  type RunState,
} from '~/features/opening-blitz/lib/run';
import { OPPONENT_ANIMATION_MS, type PositionKey, type Repertoire } from '~/features/opening-blitz/lib/types';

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

/** A line started one move before the position after `sans`, with the opponent's move into it played. */
function lineTo(sans: string[], opts = timed, now = 0): RunState {
  const before = keyAfter(sans.slice(0, -1));
  let s = startLine(newRun({}), rep, { key: before, path: pathTo(index, before), label: 'x' }, opts, now);
  expect(s.status).toBe('opponent');
  s = opponentMoved(s, rep, edge(sans.slice(0, -1), sans.at(-1)!), opts, now);
  return s;
}

const play = (s: RunState, uci: string, san: string, now = 1000) => playerMoved(s, rep, { uci, san }, timed, now);

describe('a line', () => {
  it('plays the opening move, then starts the clock once it has animated', () => {
    const s = lineTo(['e4', 'c5']);
    expect(s.status).toBe('player');
    expect(s.clockStart).toBe(OPPONENT_ANIMATION_MS);
    expect(s.deadline).toBe(OPPONENT_ANIMATION_MS + 5000);
    expect(s.line.moves.map((m) => `${m.by}:${m.san}`)).toEqual(['prefix:e4', 'opponent:c5']);
  });

  it('scores a book move and hands the turn to the opponent', () => {
    const s = play(lineTo(['e4', 'c5']), 'g1f3', 'Nf3', 1180);
    expect(s).toMatchObject({ status: 'opponent', score: 1, streak: 1, correct: 1, attempts: 1 });
    expect(s.moveTimes).toEqual([1000]);
    expect(s.feedback).toMatchObject({ tone: 'good', text: 'Correct +1', comment: 'Open Sicilian' });
    expect(s.stats[keyAfter(['e4', 'c5'])]).toEqual({ seen: 1, missed: 0, avgMs: 1000, recent: [1000] });
    expect(s.seenThisRun.has(keyAfter(['e4', 'c5']))).toBe(true);
  });

  it('accepts any of the repertoire’s moves', () => {
    const base = lineTo(['e4', 'e5']);
    expect(play(base, 'g1f3', 'Nf3').score).toBe(1);
    expect(play(base, 'f1c4', 'Bc4').score).toBe(1);
  });

  it('ends at the end of the line', () => {
    let s = play(lineTo(['e4', 'c5']), 'g1f3', 'Nf3');
    s = opponentMoved(s, rep, edge(['e4', 'c5', 'Nf3'], 'd6'), timed, 2000);
    s = play(s, 'd2d4', 'd4', 3000);
    expect(s).toMatchObject({ status: 'between', score: 2, linesCompleted: 1, deadline: null });
  });

  it('stops a line after its player-move cap (Practice misses: one move)', () => {
    const s = playerMoved(
      lineTo(['e4', 'e5']),
      rep,
      { uci: 'g1f3', san: 'Nf3' },
      { ...timed, maxPlayerMoves: 1 },
      1000,
    );
    expect(s.status).toBe('between');
  });

  it('starts on the clock when the player moves first', () => {
    const s = startLine(newRun({}), rep, { key: rep.rootKey, path: [], label: '' }, timed, 100);
    expect(s.status).toBe('player');
    expect(s.deadline).toBeGreaterThan(5100);
  });
});

describe('misses and strikes', () => {
  it('costs a strike for a legal non-book move, then reveals the book move', () => {
    const before = lineTo(['e4', 'c5']);
    const s = play(before, 'b1c3', 'Nc3');
    expect(s).toMatchObject({ status: 'revealed', strikes: 1, streak: 0, attempts: 1, score: 0, deadline: null });
    expect(s.resetKey).toBe(before.resetKey + 1);
    expect(s.hint).toEqual(['g1f3']);
    expect(s.feedback?.text).toBe('Missed — try Nf3');
    expect(s.misses).toEqual([expect.objectContaining({ played: 'Nc3', book: ['Nf3'], line: '1. e4 c5' })]);
    expect(s.stats[keyAfter(['e4', 'c5'])]).toMatchObject({ seen: 1, missed: 1 });

    // Another wrong move while revealed: no second strike.
    const again = play(s, 'b1c3', 'Nc3');
    expect(again.strikes).toBe(1);
    // Playing the revealed move goes on, without points.
    const on = play(s, 'g1f3', 'Nf3');
    expect(on).toMatchObject({ status: 'opponent', score: 0, strikes: 1 });
  });

  it('costs a strike when the clock runs out', () => {
    const s = timedOut(lineTo(['e4', 'e5']), rep);
    expect(s).toMatchObject({ status: 'revealed', strikes: 1 });
    expect(s.feedback?.text).toBe('Time — try Nf3 or Bc4');
    expect(s.misses[0].played).toBe('Time');
  });

  it('shows the answer on the third strike, then ends the run once it is played', () => {
    let s = lineTo(['e4', 'e5']);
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
    const s = { ...lineTo(['e4', 'e5']), status: 'between' as const };
    const next = vi.fn((x: RunState) => ({ ...x, status: 'opponent' as const }));
    expect(afterLine(s, next).status).toBe('opponent');
    expect(next).toHaveBeenCalledOnce();
  });

  it('counts a miss but no strike when untimed', () => {
    const untimed = { ...timed, timed: false };
    const s = lineTo(['e4', 'e5'], untimed);
    expect(s.deadline).toBeNull();
    const missed = playerMoved(s, rep, { uci: 'd2d4', san: 'd4' }, untimed, 0);
    expect(missed).toMatchObject({ status: 'revealed', strikes: 0, attempts: 1 });
    expect(missed.misses).toHaveLength(1);
  });

  it('ends a run early on End run', () => {
    expect(endRun(lineTo(['e4', 'e5']))).toMatchObject({ status: 'over', struckOut: false, deadline: null });
  });
});

describe('the answer log', () => {
  const book = keyAfter(['e4', 'e5']);

  it('logs right, wrong and timed-out answers with the moves to them and the time taken', () => {
    const right = play(lineTo(['e4', 'e5']), 'g1f3', 'Nf3', 1180);
    expect(right.answers).toEqual([
      {
        at: 1180,
        key: book,
        moves: ['e4', 'e5'],
        kind: 'book',
        outcome: 'right',
        played: 'Nf3',
        book: ['Nf3', 'Bc4'],
        ms: 1000,
        points: 1,
        streak: 0,
      },
    ]);
    const wrong = play(lineTo(['e4', 'e5']), 'd2d4', 'd4', 2180);
    expect(wrong.answers).toEqual([expect.objectContaining({ outcome: 'wrong', played: 'd4', ms: 2000, points: 0 })]);
    // Playing the revealed move isn't another answer.
    expect(play(wrong, 'g1f3', 'Nf3').answers).toHaveLength(1);
    const late = timedOut(lineTo(['e4', 'e5']), rep);
    expect(late.answers).toEqual([expect.objectContaining({ outcome: 'time', played: 'Time', ms: 5000 })]);
  });

  it('logs untimed practice answers without a time', () => {
    const untimed = { ...timed, timed: false };
    const s = playerMoved(lineTo(['e4', 'e5'], untimed), rep, { uci: 'd2d4', san: 'd4' }, untimed, 1000);
    expect(s.answers).toEqual([expect.objectContaining({ outcome: 'wrong', ms: null })]);
  });
});

describe('the streak multiplier', () => {
  it('goes up by one every 5 right in a row, up to ×5', () => {
    expect([0, 4, 5, 9, 10, 19, 20, 100].map(multiplier)).toEqual([1, 1, 2, 2, 3, 4, 5, 5]);
  });

  it('multiplies a right move by the streak before it', () => {
    const s = play({ ...lineTo(['e4', 'e5']), streak: 5, score: 5 }, 'g1f3', 'Nf3');
    expect(s).toMatchObject({ score: 7, streak: 6 });
    expect(s.feedback?.text).toBe('Correct +2');
  });

  it('drops back to ×1 after a miss', () => {
    const s = play({ ...lineTo(['e4', 'e5']), streak: 12 }, 'd2d4', 'd4');
    expect(multiplier(s.streak)).toBe(1);
  });
});

describe('input racing a delayed timeout', () => {
  it('uses the deadline for book answers, including the exact boundary', () => {
    const s = lineTo(['e4', 'e5']);
    expect(play(s, 'g1f3', 'Nf3', s.deadline! - 1).score).toBe(1);
    expect(play(s, 'g1f3', 'Nf3', s.deadline!)).toEqual(timedOut(s, rep));
  });
});
