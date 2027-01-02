import { expect, it } from 'vitest';
import { combinedLog, type PracticeRow } from '~/features/opening-blitz/lib/practice-log';
import { entries } from '~/features/opening-blitz/server/practice-log.server';
import { DEFAULT_CONFIG, type RunLog } from '~/features/opening-blitz/lib/types';

const run: RunLog = {
  id: 'abc',
  repertoireId: 'book',
  startedAt: 12,
  endedAt: null,
  timed: true,
  config: DEFAULT_CONFIG,
  review: null,
  result: null,
  engines: 'off',
};
const row = (data: RunLog): PracticeRow => ({ version: 1, device: 'phone', event: { kind: 'run', data } });

it('keeps finished totals regardless of page order and preserves interrupted runs', () => {
  const start = row(run);
  const end = row({ ...run, endedAt: 17 });
  const interrupted = row({ ...run, id: 'second', startedAt: 20 });
  for (const rows of [
    [start, end, interrupted],
    [interrupted, end, start],
  ]) {
    expect(combinedLog('sly', rows).runs.map((r) => [r.id, r.endedAt])).toEqual([
      ['abc', 17],
      ['second', null],
    ]);
  }
  expect(entries('phone', [start.event, end.event, end.event])?.size).toBe(2);
});

it('rejects malformed data before attempting any writes', () => {
  for (const bad of [
    null,
    {},
    [],
    { kind: 'game', data: {} },
    { kind: 'run', data: { ...run, id: '../abc' } },
    { kind: 'answer', data: { ...run } },
  ]) {
    expect(entries('phone', [row(run).event, bad])).toBeNull();
  }
  expect(entries('phone', Array(11).fill(row(run).event))).toBeNull();
});
