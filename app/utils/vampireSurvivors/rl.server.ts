import { getRedisClient } from '~/utils/redis.server';

// Written by the training loops (vs-bot scripts/train/hrl_loop.py, which steers the planner, and ppo_direct.py,
// which moves the character directly). Every value is JSON; lists are appended with RPUSH and trimmed (updates to
// 2,000, evals to 1,000), so they read oldest first. Each training run writes under its own prefix; `active`
// ({ prefix, title }) names the run the page shows, and the page falls back to the original run. `?run=<name>:v<n>`
// shows another run. Study notes are written by hand to the run's `studies` hash.
const prefix = '{vampire-survivors}:rl:mac:v1';
const originalTitle = 'Original training run';
const runKeys = (run: string) => ({
  status: `${run}:status`,
  updates: `${run}:updates`,
  evals: `${run}:evals`,
  events: `${run}:events`,
  studies: `${run}:studies`,
});
export const rlKeys = {
  active: '{vampire-survivors}:rl:active',
  ...runKeys(prefix),
};

/** Chart points and table rows kept per page load; a run can hold thousands of updates. */
const chartPoints = 150;
const tableRows = 40;
const overrideUpdates = 10;

export type RlEval = {
  label: string;
  set: 'eval' | 'heldout';
  update: number;
  time: string;
  pairs: number;
  medianSurvival: number | null;
  refMedianSurvival: number | null;
  pairedMedian: number | null;
  ciLow: number | null;
  ciHigh: number | null;
  wins: number;
  ties: number;
  losses: number;
  reach15: number;
  refReach15: number;
  deathsBefore10: number;
  modeShare: Record<string, number> | null;
};

export type RlUpdate = {
  update: number;
  time: string;
  games: number;
  medianSurvival: number | null;
  meanScore: number | null;
  modeShare: Record<string, number>;
  upgradeOverrideRate: number;
  upgradeOverrides: Record<string, number>;
  rolloutMin: number | null;
  /** Standard learner diagnostics the loop reports, keyed as in `learnerMetrics`. */
  metrics: Record<string, number>;
};

/** Learner diagnostics read from each update when present. A learner without a value function reports no value
 * loss; `decisionsPerSecond` is derived from the decision counts and the update's wall time. */
export const learnerMetrics = [
  'meanScore',
  'meanSurvival',
  'meanLevel',
  'entropyMove',
  'entropyMode',
  'entropyUpgrade',
  'kl',
  'clipFrac',
  'policyLoss',
  'valueLoss',
  'explainedVariance',
  'decisionsPerSecond',
] as const;

export type RlStatus = {
  phase: string;
  detail: string;
  update: number;
  time: string;
  startedAt: string;
  gamesPlayed: number;
  gameHours: number;
  progress: { done: number; expected: number } | null;
  modes: string[];
  /** `ppo-direct` for direct control; empty for the planner-steering loop. */
  learner: string;
  title: string;
};

export type RlEvent = { time: string; text: string };

/** Consecutive updates averaged into one chart point. */
export type RlUpdateSpan = {
  first: number;
  last: number;
  games: number;
  medianSurvival: number | null;
  modeShare: Record<string, number>;
  upgradeOverrideRate: number;
  rolloutMin: number | null;
  metrics: Record<string, number>;
};

export type RlDashboard = {
  studies: { id: string; title: string; time: string; summary: string }[];
  runTitle: string;
  available: boolean;
  /** Whether the run steers the planner, so planner modes and level-up overrides apply. */
  planner: boolean;
  status: RlStatus | null;
  /** The whole run, at most `chartPoints` spans. */
  updates: RlUpdateSpan[];
  /** Greedy evaluations for the chart, thinned to at most `chartPoints` and always keeping the best and latest. */
  evalPoints: RlEval[];
  /** The latest evaluations of both seed sets, newest first. */
  evalRows: RlEval[];
  best: RlEval | null;
  latestEval: RlEval | null;
  /** Level-up overrides summed over the latest updates. */
  overrides: Record<string, number>;
  events: RlEvent[];
};

const emptyDashboard = {
  studies: [],
  status: null,
  updates: [],
  evalPoints: [],
  evalRows: [],
  best: null,
  latestEval: null,
  overrides: {},
  events: [],
} satisfies Omit<RlDashboard, 'runTitle' | 'available' | 'planner'>;

type Fields = Record<string, unknown>;

const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const int = (value: unknown) => {
  const parsed = num(value);
  return parsed === null ? 0 : Math.round(parsed);
};
const text = (value: unknown, limit = 200) => (typeof value === 'string' ? value.slice(0, limit) : '');
const time = (value: unknown) => {
  const raw = text(value, 40);
  return raw && !Number.isNaN(Date.parse(raw)) ? raw : '';
};

function shares(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(
    Object.entries(value as Fields).flatMap(([key, share]) => {
      const parsed = num(share);
      return parsed === null || key.length > 32 ? [] : [[key, Math.min(1, Math.max(0, parsed))]];
    }),
  );
}

function counts(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(
    Object.entries(value as Fields).flatMap(([key, count]) => {
      const parsed = num(count);
      return parsed === null || key.length > 32 ? [] : [[key, Math.max(0, Math.round(parsed))]];
    }),
  );
}

function parse(raw: string | null): Fields | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Fields) : null;
  } catch {
    return null;
  }
}

export function parseStatus(raw: string | null): RlStatus | null {
  const fields = parse(raw);
  if (!fields || !time(fields.time)) return null;
  const progress = fields.progress as Fields | null | undefined;
  const done = num(progress?.done);
  const expected = num(progress?.expected);
  return {
    phase: text(fields.phase, 40) || 'unknown',
    detail: text(fields.detail),
    update: int(fields.update),
    time: time(fields.time),
    startedAt: time(fields.startedAt),
    gamesPlayed: int(fields.gamesPlayed),
    gameHours: num(fields.gameHours) ?? 0,
    progress: done !== null && expected ? { done: Math.round(done), expected: Math.round(expected) } : null,
    modes: Array.isArray(fields.modes) ? fields.modes.filter((mode): mode is string => typeof mode === 'string') : [],
    learner: text(fields.learner, 40),
    title: text(fields.title, 80).trim(),
  };
}

export function parseUpdate(raw: string): RlUpdate | null {
  const fields = parse(raw);
  if (!fields || num(fields.update) === null) return null;
  return {
    update: int(fields.update),
    time: time(fields.time),
    games: int(fields.games),
    medianSurvival: num(fields.medianSurvival),
    meanScore: num(fields.meanScore),
    modeShare: shares(fields.modeShare),
    upgradeOverrideRate: num(fields.upgradeOverrideRate) ?? 0,
    upgradeOverrides: counts(fields.upgradeOverrides),
    rolloutMin: num(fields.rolloutMin),
    metrics: updateMetrics(fields),
  };
}

function updateMetrics(fields: Fields): Record<string, number> {
  const metrics: Record<string, number> = {};
  for (const key of learnerMetrics) {
    const value = num(fields[key]);
    if (value !== null) metrics[key] = value;
  }
  const decisions = Object.values(counts(fields.decisions)).reduce((sum, count) => sum + count, 0);
  const wallSeconds = (num(fields.rolloutMin) ?? 0) * 60 + (num(fields.trainSec) ?? 0);
  if (metrics.decisionsPerSecond === undefined && decisions > 0 && wallSeconds > 0) {
    metrics.decisionsPerSecond = decisions / wallSeconds;
  }
  return metrics;
}

export function parseEval(raw: string): RlEval | null {
  const fields = parse(raw);
  if (!fields || num(fields.update) === null || (fields.set !== 'eval' && fields.set !== 'heldout')) return null;
  return {
    label: text(fields.label, 40),
    set: fields.set,
    update: int(fields.update),
    time: time(fields.time),
    pairs: int(fields.pairs),
    medianSurvival: num(fields.medianSurvival),
    refMedianSurvival: num(fields.refMedianSurvival),
    pairedMedian: num(fields.pairedMedian),
    ciLow: num(fields.ciLow),
    ciHigh: num(fields.ciHigh),
    wins: int(fields.wins),
    ties: int(fields.ties),
    losses: int(fields.losses),
    reach15: int(fields.reach15),
    refReach15: int(fields.refReach15),
    deathsBefore10: int(fields.deathsBefore10),
    modeShare: fields.modeShare ? shares(fields.modeShare) : null,
  };
}

export function parseEvent(raw: string): RlEvent | null {
  const fields = parse(raw);
  if (!fields || !time(fields.time)) return null;
  return { time: time(fields.time), text: text(fields.text, 300) };
}

const present = <T>(value: T | null): value is T => value !== null;

const mean = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const round = (value: number | null, places: number) => (value === null ? null : Number(value.toFixed(places)));

/** Averages consecutive updates into at most `limit` spans. Spans are counted from the newest update, so the latest
 * point is always a full span. */
export function spanUpdates(updates: RlUpdate[], limit = chartPoints): RlUpdateSpan[] {
  const size = Math.max(1, Math.ceil(updates.length / limit));
  const spans: RlUpdateSpan[] = [];
  for (let end = updates.length; end > 0; end -= size) {
    const group = updates.slice(Math.max(0, end - size), end);
    const modes = Array.from(new Set(group.flatMap((update) => Object.keys(update.modeShare))));
    spans.push({
      first: group[0].update,
      last: group[group.length - 1].update,
      games: group.reduce((sum, update) => sum + update.games, 0),
      medianSurvival: round(mean(group.flatMap((update) => update.medianSurvival ?? [])), 1),
      modeShare: Object.fromEntries(
        modes.map((mode) => [mode, round(mean(group.map((update) => update.modeShare[mode] ?? 0)), 3)!]),
      ),
      upgradeOverrideRate: round(mean(group.map((update) => update.upgradeOverrideRate)), 3) ?? 0,
      rolloutMin: round(mean(group.flatMap((update) => update.rolloutMin ?? [])), 1),
      metrics: Object.fromEntries(
        learnerMetrics.flatMap((key) => {
          const value = mean(group.flatMap((update) => update.metrics[key] ?? []));
          return value === null ? [] : [[key, Number(value.toPrecision(4))]];
        }),
      ),
    });
  }
  return spans.reverse();
}

/** The greedy evaluation with the highest paired median; the earliest wins a tie. */
export function bestEval(evals: RlEval[]): RlEval | null {
  return evals.reduce<RlEval | null>(
    (top, entry) =>
      entry.set === 'eval' &&
      entry.pairedMedian !== null &&
      (top === null || entry.pairedMedian > (top.pairedMedian ?? -Infinity))
        ? entry
        : top,
    null,
  );
}

/** At most `limit` greedy evaluations spread evenly over the run, always keeping the first, best and latest. */
export function thinEvals(evals: RlEval[], limit = chartPoints): RlEval[] {
  const greedy = evals.filter((entry) => entry.set === 'eval');
  if (greedy.length <= limit) return greedy;
  const keep = new Set(
    Array.from({ length: limit - 1 }, (_, i) => Math.round((i * (greedy.length - 1)) / (limit - 2))),
  );
  const best = bestEval(greedy);
  if (best) keep.add(greedy.indexOf(best));
  return greedy.filter((_, index) => keep.has(index));
}

function sumOverrides(updates: RlUpdate[]) {
  const totals: Record<string, number> = {};
  for (const update of updates.slice(-overrideUpdates)) {
    for (const [name, count] of Object.entries(update.upgradeOverrides)) totals[name] = (totals[name] ?? 0) + count;
  }
  return totals;
}

/** The run named by the `active` key, if it names a valid run prefix. */
export function parseActiveRun(raw: string | null): { prefix: string; title: string } | null {
  const fields = parse(raw);
  const run = text(fields?.prefix, 80);
  const title = text(fields?.title, 80).trim();
  return /^\{vampire-survivors\}:rl:[a-z0-9-]+:v\d+$/.test(run) && title ? { prefix: run, title } : null;
}

/** The prefix for a `?run=` name such as `ppo-direct:v1`, or null if the name is not a run name. */
export function runPrefix(name: string | null | undefined): string | null {
  return name && /^[a-z0-9-]{1,60}:v\d{1,4}$/.test(name) ? `{vampire-survivors}:rl:${name}` : null;
}

export async function readRlDashboard(runName?: string | null): Promise<RlDashboard> {
  const requested = runPrefix(runName);
  try {
    const redis = getRedisClient();
    const active = parseActiveRun(await redis.get(rlKeys.active));
    const run = requested ?? active?.prefix ?? prefix;
    const keys = runKeys(run);
    const [status, updates, evals, events, studies] = await redis
      .multi()
      .get(keys.status)
      .lrange(keys.updates, 0, -1)
      .lrange(keys.evals, 0, -1)
      .lrange(keys.events, -40, -1)
      .hgetall(keys.studies)
      .exec()
      .then((replies) => (replies ?? []).map(([error, value]) => (error ? null : value)));
    const list = (value: unknown) =>
      Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
    const runUpdates = list(updates).map(parseUpdate).filter(present);
    const runEvals = list(evals).map(parseEval).filter(present);
    const greedy = runEvals.filter((entry) => entry.set === 'eval');
    const runStatus = parseStatus(typeof status === 'string' ? status : null);
    const fallbackTitle = run === prefix ? originalTitle : runName!;
    return {
      studies: Object.entries(studies ?? {})
        .flatMap(([id, raw]) => {
          const row = typeof raw === 'string' ? parse(raw) : null;
          if (!row || !text(row.title) || !time(row.time) || !text(row.summary)) return [];
          return [{ id, title: text(row.title), time: time(row.time), summary: text(row.summary, 2000) }];
        })
        .sort((a, b) => Date.parse(b.time) - Date.parse(a.time)),
      runTitle: active?.prefix === run ? active.title : runStatus?.title || fallbackTitle,
      available: true,
      planner: runStatus?.learner !== 'ppo-direct',
      status: runStatus,
      updates: spanUpdates(runUpdates),
      evalPoints: thinEvals(runEvals),
      evalRows: runEvals.slice(-tableRows).reverse(),
      best: bestEval(runEvals),
      latestEval: greedy[greedy.length - 1] ?? null,
      overrides: sumOverrides(runUpdates),
      events: list(events).map(parseEvent).filter(present).reverse(),
    };
  } catch (error) {
    console.error('Vampire Survivors RL dashboard read failed:', error);
    return {
      ...emptyDashboard,
      runTitle: runName && requested ? runName : originalTitle,
      available: false,
      planner: true,
    };
  }
}
