import { describe, expect, it } from 'vitest';
import { positionWeight } from '~/features/opening-blitz/lib/scheduler';
import { RECENT_ANSWERS, recentOf, recordStat } from '~/features/opening-blitz/lib/stats';
import type { PositionStats } from '~/features/opening-blitz/lib/types';

function answer(stats: PositionStats, ...answers: (number | null)[]): PositionStats {
  return answers.reduce((s, ms) => recordStat(s, 'p', ms), stats);
}

describe('recordStat', () => {
  it('keeps lifetime totals and the last few answers', () => {
    const s = answer({}, null, 1000, 3000)['p'];
    expect(s).toEqual({ seen: 3, missed: 1, avgMs: 2000, recent: [null, 1000, 3000] });
  });

  it('forgets misses once enough right answers follow', () => {
    const missedEarly = answer({}, null, null, null, ...Array<number>(RECENT_ANSWERS).fill(1000))['p'];
    expect(missedEarly).toMatchObject({ seen: 3 + RECENT_ANSWERS, missed: 3 });
    expect(recentOf(missedEarly)).toEqual({ seen: RECENT_ANSWERS, missed: 0, avgMs: 1000 });
  });

  it('reads stats saved before recent answers were kept as their lifetime totals', () => {
    expect(recentOf({ seen: 4, missed: 1, avgMs: 900 })).toEqual({ seen: 4, missed: 1, avgMs: 900 });
  });
});

describe('practice weight', () => {
  const sched = (stats: PositionStats) => ({ seenThisRun: new Set<string>(), stats, clockMs: 5000 });

  it('drops back to a learned position’s weight after a run of right answers', () => {
    const learning = answer({}, null, null, 0);
    const learned = answer(learning, 0, 0, 0, 0);
    expect(positionWeight('p', sched(learning))).toBeGreaterThan(2);
    expect(positionWeight('p', sched(learned))).toBe(1);
  });
});
