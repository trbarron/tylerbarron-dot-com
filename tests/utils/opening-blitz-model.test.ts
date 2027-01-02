import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { buildRepertoire, parsePgn } from '~/features/opening-blitz/lib/pgn-tree';
import {
  afterLine,
  endRun,
  newRun,
  opponentMoved,
  playerMoved,
  startLine,
  timedOut,
  type RunState,
} from '~/features/opening-blitz/lib/run';
import { STRIKES } from '~/features/opening-blitz/lib/types';

// One known line. Each generated step drives the current phase, including the pause.
const rep = buildRepertoire(parsePgn('1. e4 e5 2. Nf3 *'), { side: 'white', name: 'model', source: 'pgn' });
const opts = { timed: true, clockMs: 5000, maxPlayerMoves: Infinity };
const start = (s: RunState) => startLine(s, rep, { key: rep.rootKey, path: [], label: '' }, opts, 0);
const e4 = rep.nodes[rep.rootKey].edges[0];
const e5 = rep.nodes[e4.nextKey].edges[0];
const nf3 = { uci: 'g1f3', san: 'Nf3' };
const d4 = { uci: 'd2d4', san: 'd4' };
const choices = ['right', 'right', 'wrong', 'late', 'timeout'] as const;
const input = fc.constantFrom(...choices);
type Input = (typeof choices)[number];

function step(s: RunState, action: Input): RunState {
  switch (s.status) {
    case 'between':
      return afterLine(s, start);
    case 'over':
      return s;
    case 'opponent':
      return opponentMoved(s, rep, e5, opts, 1000);
    case 'revealed':
    case 'player': {
      if (action === 'timeout') return timedOut(s, rep);
      const now = action === 'late' ? (s.deadline ?? 0) + 1 : (s.clockStart ?? 0) + 100;
      const right = s.line.key === rep.rootKey ? e4 : nf3;
      return playerMoved(s, rep, action === 'wrong' ? d4 : right, opts, now);
    }
  }
}

it('keeps the score, strikes and log consistent across timed decisions and delayed inputs', async () => {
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
        if (before.deadline !== null && (action === 'late' || action === 'timeout')) {
          expect(state.answers.at(-1)?.outcome).toBe('time');
          expect(state.score).toBe(before.score);
          expect(state.strikes).toBe(before.strikes + 1);
        }
        // Reconstruct the totals independently from the event log.
        const { answers } = state;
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
      expect(timedOut(over, rep)).toBe(over);
      expect(opponentMoved(over, rep, e5, opts, 0)).toBe(over);
      expect(afterLine(over, start)).toBe(over);
    }),
    { numRuns: 100 },
  );
});
