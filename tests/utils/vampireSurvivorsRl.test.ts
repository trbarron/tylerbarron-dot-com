import { describe, expect, it } from 'vitest';
import {
  bestEval,
  parseActiveRun,
  parseEval,
  parseEvent,
  parseRun,
  parseStatus,
  parseUpdate,
  runPrefix,
  spanUpdates,
  thinEvals,
  type RlEval,
  type RlUpdate,
} from '~/utils/vampireSurvivors/rl.server';
import { pointNear, runPoints } from '~/utils/vampireSurvivors/rlCompare';

describe('Vampire Survivors RL parsers', () => {
  it('reads a status report from the training loop', () => {
    const status = parseStatus(
      JSON.stringify({
        host: 'trb-desktop',
        phase: 'rollout',
        detail: 'update 4',
        update: 3,
        time: '2026-11-24T04:00:00Z',
        startedAt: '2026-11-24T03:05:00Z',
        gamesPlayed: 192,
        gameHours: 41.2,
        progress: { done: 20, expected: 64 },
        learner: 'ppo-direct',
        title: ' Direct-control PPO ',
        config: { lr: 0.00025 },
      }),
    );
    expect(status).toEqual({
      phase: 'rollout',
      detail: 'update 4',
      update: 3,
      time: '2026-11-24T04:00:00Z',
      startedAt: '2026-11-24T03:05:00Z',
      gamesPlayed: 192,
      gameHours: 41.2,
      progress: { done: 20, expected: 64 },
      title: 'Direct-control PPO',
    });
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

  it('keeps nullable statistics', () => {
    expect(parseUpdate(JSON.stringify({ update: 12, games: 64, medianSurvival: null }))).toMatchObject({
      update: 12,
      games: 64,
      medianSurvival: null,
      metrics: {},
    });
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
      'rust-p0712:v1',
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
      Array.from({ length: 7 }, (_, n) => update(n, n === 6 ? { medianSurvival: null } : {})),
      3,
    );
    expect(spans.map((span) => [span.first, span.last, span.games])).toEqual([
      [0, 0, 48],
      [1, 3, 144],
      [4, 6, 144],
    ]);
    expect(spans[2].medianSurvival).toBe(804.5);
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
  });

  it('drops metrics that are not finite numbers', () => {
    expect(
      parseUpdate(JSON.stringify({ update: 3, kl: 0.0013, valueLoss: 'high', clipFrac: null, entropyMode: 0.7 }))
        ?.metrics,
    ).toEqual({ kl: 0.0013 });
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

describe('run comparison', () => {
  const status = (fields: Record<string, unknown> = {}) =>
    JSON.stringify({
      phase: 'train',
      update: 283,
      time: '2026-12-04T14:09:25Z',
      startedAt: '2026-12-04T10:38:51Z',
      title: 'Direct-control PPO, restarts, 10-frame moves (Mac)',
      config: {
        numEnvs: 256,
        steps: 128,
        framesPerAction: 10,
        levelShaping: 20,
        shapingTerm: 'upgrades',
        restartShare: 0.5,
      },
      ...fields,
    });
  const evalRow = (update: number, pairedMedian: number | null, set = 'eval') =>
    JSON.stringify({ set, update, pairedMedian, medianSurvival: 600, medianLevel: 2 });

  it('reads a run with its settings and greedy evaluations', () => {
    const run = parseRun('ppo-direct:v5', status(), [
      evalRow(40, -745),
      evalRow(80, -690.5),
      evalRow(80, -100, 'heldout'),
      evalRow(120, null),
      'not json',
    ]);
    expect(run).toMatchObject({
      name: 'ppo-direct:v5',
      title: 'Direct-control PPO, restarts, 10-frame moves (Mac)',
      phase: 'train',
      update: 283,
      framesPerAction: 10,
      levelShaping: 20,
      shapingTerm: 'upgrades',
      restartShare: 0.5,
      best: { update: 80, pairedMedian: -690.5, medianSurvival: 600, medianLevel: 2 },
    });
    expect(run?.hoursPerUpdate).toBeCloseTo((256 * 128 * 10) / 60 / 3600);
    expect(run?.points.map((point) => point.update)).toEqual([40, 80]);
  });

  it('needs a status report but not a config', () => {
    expect(parseRun('ppo-direct:v1', null, [evalRow(40, -700)])).toBeNull();
    const run = parseRun('ppo-direct:v1', status({ config: null, title: '' }), []);
    expect(run).toMatchObject({ title: 'ppo-direct:v1', hoursPerUpdate: null, levelShaping: null, restartShare: 0 });
    expect(run && runPoints(run, 'hours')).toEqual([]);
  });

  it('thins long runs but keeps the best and latest evaluations', () => {
    const rows = Array.from({ length: 400 }, (_, i) => evalRow(40 * (i + 1), i === 7 ? -10 : -300));
    const points = parseRun('ppo-direct:v2', status(), rows)!.points;
    expect(points.length).toBeLessThanOrEqual(151);
    expect(points.at(-1)?.update).toBe(16_000);
    expect(points.some((point) => point.pairedMedian === -10)).toBe(true);
    expect(points.map((point) => point.update)).toEqual([...points.map((point) => point.update)].sort((a, b) => a - b));
  });

  it('places evaluations by update or by game hours', () => {
    const run = parseRun('ppo-direct:v5', status(), [evalRow(40, -745), evalRow(80, -690)])!;
    expect(runPoints(run, 'update').map((point) => point.x)).toEqual([40, 80]);
    expect(runPoints(run, 'hours').map((point) => point.x)).toEqual([
      40 * run.hoursPerUpdate!,
      80 * run.hoursPerUpdate!,
    ]);
  });

  it('finds the evaluation near a position, within half the spacing', () => {
    const points = [{ x: 40 }, { x: 80 }, { x: 120 }];
    expect(pointNear(points, 95)).toEqual({ x: 80 });
    expect(pointNear(points, 140)).toEqual({ x: 120 });
    expect(pointNear(points, 141)).toBeNull();
    expect(pointNear(points, 10)).toBeNull();
    expect(pointNear([], 10)).toBeNull();
  });
});
