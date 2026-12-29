import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { buildRepertoire, parsePgn } from '~/features/openingBlitz/lib/pgnTree';
import {
  afterLine,
  calledOutOfBook,
  endRun,
  graded,
  newRun,
  opponentDeviated,
  opponentMoved,
  playerMoved,
  startLine,
  timedOut,
  withTopReply,
  type RunState,
} from '~/features/openingBlitz/lib/run';
import { STRIKES } from '~/features/openingBlitz/lib/types';

// One known line, plus 1...c5 as an off-book reply. Each generated step
// drives the current phase, including the pause and asynchronous grading.
const rep = buildRepertoire(parsePgn('1. e4 e5 2. Nf3 *'), { side: 'white', name: 'model', source: 'pgn' });
const opts = { timed: true, clockMs: 5000, maxPlayerMoves: Infinity };
const start = (s: RunState) => startLine(s, rep, { key: rep.rootKey, path: [], label: '', deviateAt: 0 }, opts, 0);
const e4 = rep.nodes[rep.rootKey].edges[0];
const e5 = rep.nodes[e4.nextKey].edges[0];
const nf3 = { uci: 'g1f3', san: 'Nf3' };
const d4 = { uci: 'd2d4', san: 'd4' };
const choices = ['right', 'right', 'wrong', 'late', 'timeout', 'call', 'late-call'] as const;
const input = fc.constantFrom(...choices);
type Input = (typeof choices)[number];

function step(s: RunState, action: Input): RunState {
  switch (s.status) {
    case 'between':
      return afterLine(s, start);
    case 'over':
      return s;
    case 'opponent':
      return action === 'right' ? opponentMoved(s, rep, e5, opts, 1000) : opponentDeviated(s, 'c7c5', opts, 1000);
    case 'grading':
      return graded(
        s,
        action === 'timeout'
          ? null
          : { verdict: action === 'wrong' ? 'blunder' : 'good', best: 'g1f3', loss: action === 'wrong' ? 10 : 0 },
      );
    case 'revealed':
    case 'player':
    case 'deviation': {
      if (action === 'timeout') return timedOut(s, rep);
      const now = action.startsWith('late') ? (s.deadline ?? 0) + 1 : (s.clockStart ?? 0) + 100;
      if (action.endsWith('call')) return calledOutOfBook(s, rep, now);
      const right = s.line.key === rep.rootKey ? e4 : nf3;
      return playerMoved(s, rep, action === 'wrong' ? d4 : right, opts, now);
    }
  }
}

it('keeps the score, strikes and log consistent across timed decisions and delayed events', async () => {
  await fc.assert(
    fc.property(fc.array(input, { minLength: 10, maxLength: 60 }), (actions) => {
      let state = start(newRun({}));
      for (const action of actions) {
        const before = state;
        state = step(before, action);
        if (before.status === 'revealed') {
          expect(state.answers).toBe(before.answers);
          expect(state.score).toBe(before.score);
          expect(state.strikes).toBe(before.strikes);
          if (action === 'right') expect(state.status).not.toBe('revealed');
        }
        if (before.deadline !== null && (action.startsWith('late') || action === 'timeout')) {
          expect(state.answers.at(-1)?.outcome).toBe('time');
          expect(state.score).toBe(before.score);
          expect(state.strikes).toBe(before.strikes + 1);
        }
        // Reconstruct the totals independently from the event log. An
        // unchecked engine response is logged but has no effect on the score.
        const answers = state.answers.filter((a) => a.outcome !== 'unchecked');
        const hits = answers.filter((a) => a.outcome === 'right').length;
        expect(state.attempts).toBe(answers.length);
        expect(state.correct).toBe(hits);
        expect(state.strikes).toBe(answers.length - hits);
        expect(state.strikes).toBeLessThanOrEqual(STRIKES);
        expect(state.score).toBe(answers.reduce((sum, a) => sum + a.points, 0));
        expect(state.struckOut).toBe(state.strikes === STRIKES);
        if (state.status === 'over') break;
      }
      const over = endRun(state);
      expect(playerMoved(over, rep, e4, opts, 0)).toBe(over);
      expect(calledOutOfBook(over, rep, 0)).toBe(over);
      expect(timedOut(over, rep)).toBe(over);
      expect(opponentMoved(over, rep, e5, opts, 0)).toBe(over);
      expect(opponentDeviated(over, 'c7c5', opts, 0)).toBe(over);
      expect(graded(over, null)).toBe(over);
      expect(withTopReply(over, 'Nf3')).toBe(over);
      expect(afterLine(over, start)).toBe(over);
    }),
    { numRuns: 100 },
  );
});
