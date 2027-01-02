import { expect, it } from 'vitest';
import { memoryStore } from '~/features/opening-blitz/lib/storage';
import type { AnswerLog } from '~/features/opening-blitz/lib/types';

it('logs all answers but updates progress only for timed book decisions', async () => {
  const store = memoryStore();
  const run = { repertoireId: 'white', id: 'first', timed: true };
  const right: AnswerLog = {
    key: 'start',
    at: 1,
    moves: [],
    kind: 'book',
    outcome: 'right',
    played: 'e4',
    // A choice of first move: the forced 1.e4 of a one-move book isn't counted.
    book: ['e4', 'd4'],
    ms: 600,
    points: 1,
    streak: 0,
  };
  await store.addAnswer(run, right);
  await store.addAnswer(run, { ...right, kind: 'offBook', key: 'other' });
  await store.addAnswer({ ...run, id: 'review', timed: false }, { ...right, ms: null });
  await store.addAnswer({ ...run, id: 'next' }, { ...right, outcome: 'time', played: 'Time', ms: 5000, points: 0 });
  expect(await store.getStats('white')).toEqual({ start: { seen: 2, missed: 1, avgMs: 600, recent: [600, null] } });
  expect((await store.getLog('white')).answers.map((a) => a.runId)).toEqual(['first', 'first', 'review', 'next']);
  await store.remove('white');
  expect(await store.getStats('white')).toEqual({});
  expect((await store.getLog('white')).answers).toEqual([]);
});
