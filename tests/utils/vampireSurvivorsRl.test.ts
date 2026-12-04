import { describe, expect, it } from 'vitest';
import {
  bestEval,
  parseActiveRun,
  parseEval,
  parseEvent,
  parseStatus,
  parseUpdate,
  runPrefix,
  spanUpdates,
  thinEvals,
  type RlEval,
  type RlUpdate,
} from '~/utils/vampireSurvivors/rl.server';

describe('Vampire Survivors RL parsers', () => {
  it('reads a status report from the training loop', () => {
    const status = parseStatus(
      JSON.stringify({
        host: 'mac',
        phase: 'rollout',
        detail: 'p0003: 16 seeds x 4 samples from 140049',
        update: 3,
        time: '2026-11-24T04:00:00Z',
        startedAt: '2026-11-24T03:05:00Z',
        gamesPlayed: 192,
        gameHours: 41.2,
        progress: { done: 20, expected: 64 },
        modes: ['ref', 'lane'],
        config: { lr: 0.0003 },
      }),
    );
    expect(status).toEqual({
      phase: 'rollout',
      detail: 'p0003: 16 seeds x 4 samples from 140049',
      update: 3,
      time: '2026-11-24T04:00:00Z',
      startedAt: '2026-11-24T03:05:00Z',
      gamesPlayed: 192,
      gameHours: 41.2,
      progress: { done: 20, expected: 64 },
      modes: ['ref', 'lane'],
      learner: '',
      title: '',
    });
  });

  it('reads the learner and title of a direct-control run', () => {
    const status = parseStatus(
      JSON.stringify({
        phase: 'train',
        update: 9,
        time: '2026-12-04T04:00:00Z',
        learner: 'ppo-direct',
        title: ' Direct-control PPO ',
        modes: [],
      }),
    );
    expect(status).toMatchObject({ learner: 'ppo-direct', title: 'Direct-control PPO', modes: [] });
  });

  it('drops malformed values instead of failing the page', () => {
    expect(parseStatus(null)).toBeNull();
    expect(parseStatus('not json')).toBeNull();
    expect(parseStatus(JSON.stringify({ phase: 'eval' }))).toBeNull();
    expect(
      parseStatus(JSON.stringify({ time: '2026-11-24T04:00:00Z', progress: { done: 1, expected: 0 } }))?.progress,
    ).toBeNull();
    expect(parseUpdate('[1, 2]')).toBeNull();
    expect(parseEval(JSON.stringify({ update: 6, set: 'train' }))).toBeNull();
    expect(parseEvent(JSON.stringify({ text: 'no time' }))).toBeNull();
  });

  it('clamps mode shares and keeps nullable statistics', () => {
    const update = parseUpdate(
      JSON.stringify({
        update: 12,
        time: '2026-11-24T08:00:00Z',
        games: 64,
        medianSurvival: 842.5,
        modeShare: { ref: 1.2, drift: -0.1, lane: 'x' },
      }),
    );
    expect(update?.modeShare).toEqual({ ref: 1, drift: 0 });
    expect(update?.upgradeOverrides).toEqual({});
    const evaluation = parseEval(
      JSON.stringify({
        label: 'p0012',
        set: 'eval',
        update: 12,
        pairedMedian: 6.5,
        ciLow: null,
        ciHigh: 31,
        wins: 26,
        ties: 5,
        losses: 17,
      }),
    );
    expect(evaluation).toMatchObject({
      label: 'p0012',
      pairedMedian: 6.5,
      ciLow: null,
      ciHigh: 31,
      wins: 26,
      modeShare: null,
    });
  });
});

describe('runPrefix', () => {
  it('maps a run name to its prefix', () => {
    expect(runPrefix('ppo-direct:v1')).toBe('{vampire-survivors}:rl:ppo-direct:v1');
  });

  it('ignores anything that is not a run name', () => {
    for (const name of [
      null,
      undefined,
      '',
      'ppo-direct',
      'ppo-direct:v1:status',
      '{vampire-survivors}:rl:mac:v1',
      'PPO:v1',
      'a b:v1',
    ]) {
      expect(runPrefix(name)).toBeNull();
    }
  });
});

describe('parseActiveRun', () => {
  it('accepts a run prefix in the Vampire Survivors namespace with a title', () => {
    expect(
      parseActiveRun(
        JSON.stringify({ prefix: '{vampire-survivors}:rl:full-p0196:v1', title: 'Training run from p0196' }),
      ),
    ).toEqual({ prefix: '{vampire-survivors}:rl:full-p0196:v1', title: 'Training run from p0196' });
  });

  it('rejects other keys, missing titles and malformed values', () => {
    expect(parseActiveRun(null)).toBeNull();
    expect(parseActiveRun('nope')).toBeNull();
    expect(parseActiveRun(JSON.stringify({ prefix: 'sessions:admin', title: 'x' }))).toBeNull();
    expect(parseActiveRun(JSON.stringify({ prefix: '{vampire-survivors}:rl:full-p0196:v1', title: ' ' }))).toBeNull();
    expect(parseActiveRun(JSON.stringify({ prefix: '{vampire-survivors}:leaderboard:v1', title: 'x' }))).toBeNull();
  });
});

const update = (n: number, fields: Partial<RlUpdate> = {}): RlUpdate => ({
  update: n,
  time: '2026-12-03T23:00:00Z',
  games: 48,
  medianSurvival: 800 + n,
  meanScore: null,
  modeShare: { lane: 0.5, hunt: 0.5 },
  upgradeOverrideRate: 0.5,
  upgradeOverrides: {},
  rolloutMin: 0.4,
  metrics: { kl: 0.002 },
  ...fields,
});

const evaluation = (n: number, pairedMedian: number | null, set: RlEval['set'] = 'eval') =>
  parseEval(JSON.stringify({ label: `p${n}`, set, update: n, pairedMedian }))!;

describe('spanUpdates', () => {
  it('keeps one point per update when the run is short', () => {
    const spans = spanUpdates([update(0), update(1)], 150);
    expect(spans.map((span) => [span.first, span.last, span.medianSurvival])).toEqual([
      [0, 0, 800],
      [1, 1, 801],
    ]);
  });

  it('averages long runs into full spans ending at the latest update', () => {
    const spans = spanUpdates(
      Array.from({ length: 7 }, (_, n) => update(n, n === 6 ? { medianSurvival: null, modeShare: { lane: 1 } } : {})),
      3,
    );
    expect(spans.map((span) => [span.first, span.last, span.games])).toEqual([
      [0, 0, 48],
      [1, 3, 144],
      [4, 6, 144],
    ]);
    expect(spans[2].medianSurvival).toBe(804.5);
    expect(spans[2].modeShare).toEqual({ lane: 0.667, hunt: 0.333 });
  });
});

describe('learner metrics', () => {
  it('reads a direct-control PPO row', () => {
    const parsed = parseUpdate(
      JSON.stringify({
        update: 10,
        first: 6,
        time: '2026-12-04T04:00:00Z',
        games: 1840,
        decisionCount: 163840,
        meanScore: 19.4,
        meanSurvival: 18.7,
        medianSurvival: 18,
        meanLevel: 1.8,
        entropyMove: 2.02,
        entropyUpgrade: 1.31,
        policyLoss: -0.0041,
        valueLoss: 0.0007,
        kl: 0.014,
        clipFrac: 0.21,
        explainedVariance: 0.71,
        decisionsPerSecond: 3890,
        gradNorm: 0.4,
      }),
    )!;
    expect(parsed.metrics).toEqual({
      meanScore: 19.4,
      meanSurvival: 18.7,
      meanLevel: 1.8,
      entropyMove: 2.02,
      entropyUpgrade: 1.31,
      kl: 0.014,
      clipFrac: 0.21,
      policyLoss: -0.0041,
      valueLoss: 0.0007,
      explainedVariance: 0.71,
      decisionsPerSecond: 3890,
    });
    expect(parsed.modeShare).toEqual({});
  });

  it('reads standard diagnostics and derives decisions per second', () => {
    const parsed = parseUpdate(
      JSON.stringify({
        update: 3,
        meanScore: 856.25,
        kl: 0.0013,
        clipFrac: 0.0024,
        entropyMode: 'high',
        decisions: { mode: 9816, upgrade: 692 },
        rolloutMin: 0.4,
        trainSec: 0.1,
      }),
    );
    expect(parsed?.metrics).toEqual({
      meanScore: 856.25,
      kl: 0.0013,
      clipFrac: 0.0024,
      decisionsPerSecond: 10508 / 24.1,
    });
    expect(parseUpdate(JSON.stringify({ update: 4, rolloutMin: 0 }))?.metrics).toEqual({});
  });

  it('averages each metric over the updates that report it', () => {
    const [span] = spanUpdates(
      [update(0, { metrics: { kl: 0.001 } }), update(1, { metrics: { kl: 0.002, valueLoss: 4 } })],
      1,
    );
    expect(span.metrics).toEqual({ kl: 0.0015, valueLoss: 4 });
  });
});

describe('evaluation summaries', () => {
  it('picks the earliest greedy evaluation with the best paired median', () => {
    const evals = [evaluation(0, 10), evaluation(8, 40), evaluation(8, 90, 'heldout'), evaluation(16, 40)];
    expect(bestEval(evals)?.update).toBe(8);
    expect(bestEval([evaluation(0, null)])).toBeNull();
  });

  it('thins long runs but keeps the first, best and latest greedy evaluations', () => {
    const evals = Array.from({ length: 50 }, (_, n) => evaluation(n * 8, n === 13 ? 99 : n));
    const kept = thinEvals([...evals, evaluation(400, 120, 'heldout')], 10);
    expect(kept.length).toBeLessThanOrEqual(10);
    expect(kept.every((entry) => entry.set === 'eval')).toBe(true);
    expect(kept.map((entry) => entry.update)).toEqual(expect.arrayContaining([0, 104, 392]));
    expect(thinEvals(evals.slice(0, 5), 10)).toHaveLength(5);
  });
});
