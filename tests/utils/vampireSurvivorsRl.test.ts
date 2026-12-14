import { describe, expect, it } from 'vitest';
import {
  bestEval,
  combineRlRuns,
  parseActiveRun,
  parseEval,
  parseEvent,
  parseReference,
  parseRun,
  parseSeedRows,
  parseStatus,
  parseTraceSnapshots,
  parseUpdate,
  runPrefix,
  dashboardRunNames,
  spanUpdates,
  thinEvals,
  thinSeedEvals,
  type RlEval,
  type RlRunBundle,
  type RlUpdate,
} from '~/utils/vampireSurvivors/rl.server';
import { pointNear } from '~/utils/vampireSurvivors/rlCompare';
import { parseWindow, windowParams } from '~/utils/vampireSurvivors/rlWindow';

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
        best: { label: 'u40', update: 40, meanSurvival: 1400, pairedMean: 3.6 },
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
      best: { label: 'u40', update: 40 },
    });
    expect(
      parseStatus(JSON.stringify({ time: '2026-11-24T04:00:00Z', best: { label: 'v8-u2280', update: null } }))?.best,
    ).toEqual({ label: 'v8-u2280', update: null });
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

describe('dashboard run selection', () => {
  const names = Array.from({ length: 13 }, (_, index) => 'ppo-direct:v' + (index + 1));
  it('keeps an older active run and the latest eleven versions in order', () => {
    expect(dashboardRunNames(names, runPrefix(names[0]))).toEqual([names[0], ...names.slice(2)]);
  });

  it('includes a new active run before registration and ignores invalid names', () => {
    expect(dashboardRunNames(['bad', names[0]], runPrefix(names[1]))).toEqual(names.slice(0, 2));
    expect(dashboardRunNames(names, null)).toEqual(names.slice(1));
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

const evaluation = (n: number, meanSurvival: number | null, set: RlEval['set'] = 'eval', medianSurvival = 0) =>
  parseEval(JSON.stringify({ label: `p${n}`, set, update: n, meanSurvival, medianSurvival }))!;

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
    expect(parseUpdate('{"update": 2022, "games": 52, "kl": 0.0127, "gradNorm": Infinity}')?.metrics).toEqual({
      kl: 0.0127,
    });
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
  it('picks the earliest greedy evaluation with the best mean survival, as training does', () => {
    const evals = [
      evaluation(0, 610, 'eval', 1500),
      evaluation(8, 840),
      evaluation(8, 990, 'heldout'),
      evaluation(16, 840),
    ];
    expect(bestEval(evals)?.update).toBe(8);
    expect(bestEval([evaluation(0, null)])).toBeNull();
  });

  it('thins long runs but keeps the first, best and latest greedy evaluations', () => {
    const evals = Array.from({ length: 50 }, (_, n) => evaluation(n * 8, n === 13 ? 999 : 600 + n));
    const kept = thinEvals([...evals, evaluation(400, 1200, 'heldout')], 10);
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
  const evalRow = (update: number, medianSurvival: number | null, pairedMedian: number | null = -100, set = 'eval') =>
    JSON.stringify({ set, update, pairedMedian, medianSurvival, refMedianSurvival: 850, medianLevel: 2 });

  it('reads a run with its settings and greedy evaluations', () => {
    const run = parseRun('ppo-direct:v5', status(), [
      evalRow(40, 520, -330),
      evalRow(80, 615.5, -234.5),
      evalRow(80, 900, 50, 'heldout'),
      evalRow(120, null, null),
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
      best: { update: 80, medianSurvival: 615.5, refMedianSurvival: 850, pairedMedian: -234.5, medianLevel: 2 },
    });
    expect(run?.hoursPerUpdate).toBeCloseTo((256 * 128 * 10) / 60 / 3600);
    expect(run?.points.map((point) => point.update)).toEqual([40, 80]);
  });

  it('needs a status report but not a config', () => {
    expect(parseRun('ppo-direct:v1', null, [evalRow(40, 500)])).toBeNull();
    const run = parseRun('ppo-direct:v1', status({ config: null, title: '' }), []);
    expect(run).toMatchObject({ title: 'ppo-direct:v1', hoursPerUpdate: null, levelShaping: null, restartShare: 0 });
  });

  it('thins long runs but keeps the best and latest evaluations', () => {
    const rows = Array.from({ length: 400 }, (_, i) => evalRow(40 * (i + 1), i === 7 ? 940 : 600));
    const points = parseRun('ppo-direct:v2', status(), rows)!.points;
    expect(points.length).toBeLessThanOrEqual(151);
    expect(points.at(-1)?.update).toBe(16_000);
    expect(points.some((point) => point.medianSurvival === 940)).toBe(true);
    expect(points.map((point) => point.update)).toEqual([...points.map((point) => point.update)].sort((a, b) => a - b));
  });

  it('finds the evaluation near an update, within half the spacing', () => {
    const points = [{ update: 40 }, { update: 80 }, { update: 120 }];
    expect(pointNear(points, 95)).toEqual({ update: 80 });
    expect(pointNear(points, 140)).toEqual({ update: 120 });
    expect(pointNear(points, 141)).toBeNull();
    expect(pointNear(points, 10)).toBeNull();
    expect(pointNear([], 10)).toBeNull();
  });
});

describe('showcase seeds and 48-seed distribution parsers', () => {
  it('parses compact seed rows and drops malformed entries', () => {
    expect(parseSeedRows([[411001, 872, 18, 2410, 1620], ['bad'], [411002, 740, 14, 1500]])).toEqual([
      { seed: 411001, survived: 872, level: 18, kills: 2410, xp: 1620 },
      { seed: 411002, survived: 740, level: 14, kills: 1500, xp: 0 },
    ]);
    expect(parseSeedRows('nope')).toBeNull();
    expect(parseSeedRows([])).toBeNull();
  });

  it('parses planner reference with showcase seeds and sorted traces', () => {
    const ref = parseReference(
      JSON.stringify({
        eval: [
          [411021, 673, 14, 1521, 980],
          [411017, 910, 20, 4009, 2600],
        ],
        showcaseSeeds: [411021, 411017],
        plannerTraces: {
          '411021': [
            [60, 3, 25, 40, 95],
            [0, 1, 0, 0, 100],
          ],
        },
      }),
    );
    expect(ref?.showcaseSeeds).toEqual([411021, 411017]);
    expect(ref?.eval).toHaveLength(2);
    expect(ref?.plannerTraces['411021']).toEqual([
      { t: 0, level: 1, xp: 0, kills: 0, hp: 100 },
      { t: 60, level: 3, xp: 25, kills: 40, hp: 95 },
    ]);
    expect(parseReference(null)).toBeNull();
    expect(parseReference('not json')).toBeNull();
  });

  it('merges best/latest trace snapshots with matching milestone updates and thins long histories', () => {
    const makeSnap = (update: number, survival: number) =>
      JSON.stringify({
        update,
        time: '2026-12-04T20:00:00Z',
        medianSurvival: survival,
        seeds: {
          '411021': [
            [0, 1, 0, 0, 100],
            [survival, 15, 1100, 2000, 0],
          ],
        },
      });
    const hash: Record<string, string> = {
      u40: makeSnap(40, 720),
      u200: makeSnap(200, 810),
      u400: makeSnap(400, 860),
      u600: makeSnap(600, 935),
      best: makeSnap(600, 935),
      u800: makeSnap(800, 890),
      u1000: makeSnap(1000, 905),
      u2000: makeSnap(2000, 915),
      latest: makeSnap(2000, 915),
      malformed: 'not json',
    };
    const snapshots = parseTraceSnapshots(hash, 5);
    expect(snapshots.length).toBeLessThanOrEqual(5);
    expect(snapshots.map((s) => s.update)).toEqual([...snapshots.map((s) => s.update)].sort((a, b) => a - b));
    expect(snapshots[0].update).toBe(40);
    expect(snapshots.find((s) => s.update === 600)?.isBest).toBe(true);
    expect(snapshots[snapshots.length - 1]).toMatchObject({ update: 2000, isLatest: true });
  });

  it('thins per-seed eval checkpoints while ignoring evals without seeds or heldout rows', () => {
    const evals: RlEval[] = [
      parseEval(JSON.stringify({ label: 'u40', set: 'eval', update: 40, medianSurvival: 700 }))!,
      parseEval(
        JSON.stringify({
          label: 'u80',
          set: 'eval',
          update: 80,
          medianSurvival: 820,
          seeds: [[411001, 820, 15, 2000, 1100]],
        }),
      )!,
      parseEval(
        JSON.stringify({
          label: 'u120',
          set: 'heldout',
          update: 120,
          medianSurvival: 900,
          seeds: [[431001, 900, 17, 2500, 1400]],
        }),
      )!,
      parseEval(
        JSON.stringify({
          label: 'u160',
          set: 'eval',
          update: 160,
          medianSurvival: 880,
          seeds: [[411001, 880, 16, 2200, 1250]],
        }),
      )!,
    ];
    const kept = thinSeedEvals(evals, 10);
    expect(kept.map((e) => e.update)).toEqual([80, 160]);
    expect(kept[0].seeds[0]).toEqual({ seed: 411001, survived: 820, level: 15, kills: 2000, xp: 1100 });
  });

  it('stitches sequential versions onto one continuous cumulative timeline', () => {
    const bundles: RlRunBundle[] = [
      {
        name: 'ppo-direct:v7',
        status: parseStatus(
          JSON.stringify({
            phase: 'train',
            update: 40,
            time: '2026-12-05T12:30:00Z',
            startedAt: '2026-12-05T12:20:00Z',
            gamesPlayed: 200,
            gameHours: 50,
            title: 'Direct-control PPO, u3160 baseline',
          }),
        ),
        updates: [parseUpdate(JSON.stringify({ update: 40, games: 200, meanSurvival: 1000 }))!],
        evals: [
          parseEval(
            JSON.stringify({
              label: 'u40',
              set: 'eval',
              update: 40,
              time: '2026-12-05T12:29:00Z',
              meanSurvival: 1017,
              medianSurvival: 1017,
              seeds: [[411001, 1017, 20, 3000, 2000]],
            }),
          )!,
        ],
        events: [parseEvent(JSON.stringify({ time: '2026-12-05T12:29:00Z', text: 'new best v7' }))!],
        studies: [],
        reference: null,
        traces: parseTraceSnapshots({
          latest: JSON.stringify({ update: 40, medianSurvival: 1017, seeds: { 411001: [[0, 1, 0, 0, 100]] } }),
        }),
      },
      {
        name: 'ppo-direct:v6',
        status: parseStatus(
          JSON.stringify({
            phase: 'stopped',
            update: 1000,
            time: '2026-12-05T08:00:00Z',
            startedAt: '2026-12-04T15:00:00Z',
            gamesPlayed: 5000,
            gameHours: 1200,
            title: 'Direct-control PPO, imitation warm start',
          }),
        ),
        updates: [parseUpdate(JSON.stringify({ update: 500, games: 2500, meanSurvival: 900 }))!],
        evals: [
          parseEval(
            JSON.stringify({
              label: 'u600',
              set: 'eval',
              update: 600,
              time: '2026-12-05T04:00:00Z',
              meanSurvival: 1208,
              medianSurvival: 1208,
              seeds: [[411001, 1208, 22, 3400, 2600]],
            }),
          )!,
        ],
        events: [parseEvent(JSON.stringify({ time: '2026-12-05T04:00:00Z', text: 'new best v6' }))!],
        studies: [],
        reference: null,
        traces: parseTraceSnapshots({
          best: JSON.stringify({ update: 600, medianSurvival: 1208, seeds: { 411001: [[0, 1, 0, 0, 100]] } }),
        }),
      },
    ];
    const fallback = combineRlRuns(bundles, { prefix: runPrefix('ppo-direct:v8')!, title: 'Pending run' });
    expect(fallback).toMatchObject({ runName: 'ppo-direct:v7', runTitle: bundles[0].status!.title });
    const combined = combineRlRuns(bundles, {
      prefix: '{vampire-survivors}:rl:ppo-direct:v7',
      title: 'Direct-control PPO, u3160 baseline',
    });
    expect(combined.status).toMatchObject({ phase: 'train', update: 1040, gamesPlayed: 5200, gameHours: 1250 });
    expect(combined.boundaries).toEqual([
      { label: 'v6', title: 'Direct-control PPO, imitation warm start', update: 0 },
      { label: 'v7', title: 'Direct-control PPO, u3160 baseline', update: 1000 },
    ]);
    expect(combined.evalPoints.map((e) => ({ label: e.label, update: e.update }))).toEqual([
      { label: 'v6 u600', update: 600 },
      { label: 'v7 u40', update: 1040 },
    ]);
    expect(combined.best?.label).toBe('v6 u600');
    expect(combined.traces.map((t) => ({ label: t.label, isBest: t.isBest, isLatest: t.isLatest }))).toEqual([
      { label: 'v6 u600', isBest: true, isLatest: false },
      { label: 'v7 u40', isBest: false, isLatest: true },
    ]);
    expect(combined.events.map((e) => `${e.version}:${e.text}`)).toEqual(['v7:new best v7', 'v6:new best v6']);
  });
});

describe('update window', () => {
  const bundle = (name: string, last: number): RlRunBundle => ({
    name,
    status: null,
    updates: Array.from({ length: last }, (_, i) => update(i + 1)),
    evals: Array.from({ length: last / 40 }, (_, i) => evaluation((i + 1) * 40, 900 + i)),
    events: [],
    studies: [],
    reference: null,
    traces: [],
  });
  const bundles = [bundle('ppo-direct:v1', 2000), bundle('ppo-direct:v2', 1200)];

  it('reads the window from the URL and falls back to the latest 1,000 updates', () => {
    expect(parseWindow(new URLSearchParams(''))).toEqual({ size: 1000, end: null });
    expect(parseWindow(new URLSearchParams('window=250&end=1800'))).toEqual({ size: 250, end: 1800 });
    expect(parseWindow(new URLSearchParams('window=all&end=1800'))).toEqual({ size: null, end: null });
    expect(parseWindow(new URLSearchParams('window=37&end=-4'))).toEqual({ size: 37, end: null });
  });

  it('leaves defaults out of the URL and keeps other params', () => {
    const params = new URLSearchParams('run=ppo-direct:v2&window=250&end=900');
    expect(windowParams(params, { size: 1000, end: null }).toString()).toBe('run=ppo-direct%3Av2');
    expect(windowParams(params, { size: null, end: 900 }).toString()).toBe('run=ppo-direct%3Av2&window=all');
    expect(windowParams(params, { size: 4000, end: 1500 }).toString()).toBe('run=ppo-direct%3Av2&window=4000&end=1500');
  });

  it('charts only the updates and evaluations in the window', () => {
    const latest = combineRlRuns(bundles, null, { size: 1000, end: null });
    expect(latest.axis).toEqual({ first: 1, latest: 3200, from: 2200, to: 3200 });
    expect(latest.updates[0].first).toBe(2201);
    expect(latest.updates.at(-1)?.last).toBe(3200);
    expect(latest.evalPoints[0].update).toBe(2240);
    expect(latest.evalPoints.at(-1)?.update).toBe(3200);

    const earlier = combineRlRuns(bundles, null, { size: 250, end: 1000 });
    expect(earlier.axis).toEqual({ first: 1, latest: 3200, from: 750, to: 1000 });
    expect(earlier.updates.map((span) => span.last - span.first + 1).reduce((a, b) => a + b, 0)).toBe(250);
    expect(earlier.evalPoints.map((entry) => entry.update)).toEqual([760, 800, 840, 880, 920, 960, 1000]);
    expect(earlier.evalRows[0].update).toBe(3200);
  });

  it('clamps an end past the latest update and shows everything without a size', () => {
    expect(combineRlRuns(bundles, null, { size: 1000, end: 9999 }).axis.to).toBe(3200);
    const all = combineRlRuns(bundles, null, { size: null, end: null });
    expect(all.axis).toEqual({ first: 1, latest: 3200, from: 0, to: 3200 });
    expect(all.updates[0].first).toBe(1);
  });
});

describe('the best checkpoint is the one training keeps', () => {
  const bundle = (best: Record<string, unknown> | null) => ({
    name: 'ppo-direct:v8',
    status: parseStatus(
      JSON.stringify({ phase: 'train', update: 90, time: '2026-12-06T02:00:00Z', title: 'v8', best }),
    ),
    updates: [],
    evals: [40, 80].map((update) =>
      parseEval(
        JSON.stringify({
          label: `u${update}`,
          set: 'eval',
          update,
          meanSurvival: update === 40 ? 1400 : 1500,
          pairedMean: update === 40 ? 3.6 : -20,
          benchmark: 'v8-u20',
          seeds: [[411001, 1500, 30, 5000, 7000]],
        }),
      )!,
    ),
    events: [],
    studies: [],
    reference: null,
    traces: parseTraceSnapshots({
      u40: JSON.stringify({ update: 40, seeds: { 411001: [[0, 1, 0, 0, 100]] } }),
      latest: JSON.stringify({ update: 80, seeds: { 411001: [[0, 1, 0, 0, 100]] } }),
    }),
  });

  it('follows the trainer, not the highest raw mean', () => {
    const combined = combineRlRuns([bundle({ label: 'u40', update: 40 })]);
    expect(combined.best?.update).toBe(40);
    expect(combined.bestUpdate).toBe(40);
    expect(combined.traces.find((t) => t.isBest)?.update).toBe(40);
    expect(combined.best?.benchmark).toBe('v8-u20');
  });

  it('reads a benchmark best by its name, and falls back to the highest mean without one', () => {
    expect(combineRlRuns([bundle({ label: 'v8-u40', update: null })]).bestUpdate).toBe(40);
    const fallback = combineRlRuns([bundle(null)]);
    expect(fallback.best?.update).toBe(80);
  });
});
