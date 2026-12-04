import { getRedisClient } from '~/utils/redis.server';

// Written by the direct-control PPO trainer (vs-bot scripts/train/ppo_direct.py). Every value is JSON; lists are
// appended with RPUSH and trimmed (updates to 2,000, evals to 1,000), so they read oldest first. Each training run
// writes under its own prefix; `active` ({ prefix, title }) names the run the page shows, and `?run=ppo-<name>:v<n>`
// shows another PPO run. Study notes are written by hand to the run's `studies` hash. `runs` is a hash of every PPO run
// (field = run name such as `ppo-direct:v4`), written by the trainer when a run starts.
const defaultTitle = 'Training run';
const runKeys = (run: string) => ({
  status: `${run}:status`,
  updates: `${run}:updates`,
  evals: `${run}:evals`,
  events: `${run}:events`,
  studies: `${run}:studies`,
});
export const rlKeys = { active: '{vampire-survivors}:rl:active', runs: '{vampire-survivors}:rl:runs' };

/** Chart points and table rows kept per page load; a run can hold thousands of updates. */
const chartPoints = 150;
const tableRows = 40;
/** Runs read for the comparison, newest first. */
const maxRuns = 12;
/** Game frames per second; a run's game hours per update follow from its games, steps and frames per move. */
const framesPerSecond = 60;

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
};

export type RlUpdate = {
  update: number;
  time: string;
  games: number;
  medianSurvival: number | null;
  meanScore: number | null;
  /** Standard learner diagnostics the loop reports, keyed as in `learnerMetrics`. */
  metrics: Record<string, number>;
};

/** Learner diagnostics read from each update when present. */
export const learnerMetrics = [
  'meanScore',
  'meanSurvival',
  'meanLevel',
  'entropyMove',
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
  title: string;
};

export type RlEvent = { time: string; text: string };

/** Consecutive updates averaged into one chart point. */
export type RlUpdateSpan = {
  first: number;
  last: number;
  games: number;
  medianSurvival: number | null;
  metrics: Record<string, number>;
};

export type RlDashboard = {
  studies: { id: string; title: string; time: string; summary: string }[];
  runTitle: string;
  /** The run shown, such as `ppo-direct:v4`. */
  runName: string | null;
  available: boolean;
  status: RlStatus | null;
  /** The whole run, at most `chartPoints` spans. */
  updates: RlUpdateSpan[];
  /** Greedy evaluations for the chart, thinned to at most `chartPoints` and always keeping the best and latest. */
  evalPoints: RlEval[];
  /** The latest evaluations of both seed sets, newest first. */
  evalRows: RlEval[];
  best: RlEval | null;
  events: RlEvent[];
};

/** One greedy evaluation of a run, for the comparison. */
export type RlRunPoint = {
  update: number;
  medianSurvival: number;
  refMedianSurvival: number | null;
  pairedMedian: number | null;
  medianLevel: number | null;
};

/** A PPO run's settings, progress and greedy evaluations, for the comparison across runs. */
export type RlRun = {
  name: string;
  title: string;
  phase: string;
  time: string;
  startedAt: string;
  update: number;
  /** Game hours played in training per update, or null when the run did not report its config. */
  hoursPerUpdate: number | null;
  framesPerAction: number | null;
  levelShaping: number | null;
  shapingTerm: 'level' | 'upgrades';
  restartShare: number;
  /** Greedy evaluations with a median survival time, at most `chartPoints`. */
  points: RlRunPoint[];
  best: RlRunPoint | null;
};

const emptyDashboard = {
  studies: [],
  runName: null,
  status: null,
  updates: [],
  evalPoints: [],
  evalRows: [],
  best: null,
  events: [],
} satisfies Omit<RlDashboard, 'runTitle' | 'available'>;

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
    metrics: updateMetrics(fields),
  };
}

function updateMetrics(fields: Fields): Record<string, number> {
  const metrics: Record<string, number> = {};
  for (const key of learnerMetrics) {
    const value = num(fields[key]);
    if (value !== null) metrics[key] = value;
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
    spans.push({
      first: group[0].update,
      last: group[group.length - 1].update,
      games: group.reduce((sum, update) => sum + update.games, 0),
      medianSurvival: round(mean(group.flatMap((update) => update.medianSurvival ?? [])), 1),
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

/** The greedy evaluation with the highest median survival; the earliest wins a tie. */
export function bestEval(evals: RlEval[]): RlEval | null {
  return evals.reduce<RlEval | null>(
    (top, entry) =>
      entry.set === 'eval' &&
      entry.medianSurvival !== null &&
      (top === null || entry.medianSurvival > (top.medianSurvival ?? -Infinity))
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

/** The run named by the `active` key, if it names a valid run prefix. */
export function parseActiveRun(raw: string | null): { prefix: string; title: string } | null {
  const fields = parse(raw);
  const run = text(fields?.prefix, 80);
  const title = text(fields?.title, 80).trim();
  return /^\{vampire-survivors\}:rl:[a-z0-9-]+:v\d+$/.test(run) && title ? { prefix: run, title } : null;
}

/** The prefix for a `?run=` name such as `ppo-direct:v1`, or null if the name is not a PPO run name. */
export function runPrefix(name: string | null | undefined): string | null {
  return name && /^ppo-[a-z0-9-]{1,56}:v\d{1,4}$/.test(name) ? `{vampire-survivors}:rl:${name}` : null;
}

/** A run's status report and evaluations as one comparison entry, or null without a status report. */
export function parseRun(name: string, rawStatus: string | null, rawEvals: string[]): RlRun | null {
  const status = parse(rawStatus);
  if (!status || !time(status.time)) return null;
  const config: Fields =
    status.config && typeof status.config === 'object' && !Array.isArray(status.config)
      ? (status.config as Fields)
      : {};
  const games = num(config.numEnvs);
  const steps = num(config.steps);
  const frames = num(config.framesPerAction);
  const evals = rawEvals.flatMap((raw) => {
    const fields = parse(raw);
    const medianSurvival = num(fields?.medianSurvival);
    if (!fields || fields.set !== 'eval' || num(fields.update) === null || medianSurvival === null) return [];
    return [
      {
        update: int(fields.update),
        medianSurvival,
        refMedianSurvival: num(fields.refMedianSurvival),
        pairedMedian: num(fields.pairedMedian),
        medianLevel: num(fields.medianLevel),
      },
    ];
  });
  const size = Math.max(1, Math.ceil(evals.length / chartPoints));
  const points = evals.filter((_, index) => (evals.length - 1 - index) % size === 0);
  const best = evals.reduce<RlRunPoint | null>(
    (top, point) => (top === null || point.medianSurvival > top.medianSurvival ? point : top),
    null,
  );
  if (best && !points.includes(best)) {
    const after = points.findIndex((point) => point.update > best.update);
    points.splice(after < 0 ? points.length : after, 0, best);
  }
  return {
    name,
    title: text(status.title, 80).trim() || name,
    phase: text(status.phase, 40) || 'unknown',
    time: time(status.time),
    startedAt: time(status.startedAt),
    update: int(status.update),
    hoursPerUpdate: games && steps && frames ? (games * steps * frames) / framesPerSecond / 3600 : null,
    framesPerAction: frames,
    levelShaping: num(config.levelShaping),
    shapingTerm: config.shapingTerm === 'upgrades' ? 'upgrades' : 'level',
    restartShare: num(config.restartShare) ?? 0,
    points,
    best,
  };
}

/** Every registered PPO run with a status report, oldest first. An unreadable registry gives no runs. */
export async function readRlRuns(): Promise<RlRun[]> {
  try {
    const redis = getRedisClient();
    const names = Object.keys(await redis.hgetall(rlKeys.runs))
      .filter((name) => runPrefix(name) !== null)
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
      .slice(0, maxRuns);
    if (!names.length) return [];
    const multi = redis.multi();
    for (const name of names) {
      const keys = runKeys(runPrefix(name)!);
      multi.get(keys.status).lrange(keys.evals, 0, -1);
    }
    const replies = ((await multi.exec()) ?? []).map(([error, value]) => (error ? null : value));
    const strings = (value: unknown) =>
      Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
    return names
      .map((name, i) => {
        const status = replies[2 * i];
        return parseRun(name, typeof status === 'string' ? status : null, strings(replies[2 * i + 1]));
      })
      .filter(present)
      .sort((a, b) => Date.parse(a.startedAt || a.time) - Date.parse(b.startedAt || b.time));
  } catch (error) {
    console.error('Vampire Survivors RL runs read failed:', error);
    return [];
  }
}

export async function readRlDashboard(runName?: string | null): Promise<RlDashboard> {
  const requested = runPrefix(runName);
  try {
    const redis = getRedisClient();
    const active = parseActiveRun(await redis.get(rlKeys.active));
    const run = requested ?? active?.prefix;
    if (!run) return { ...emptyDashboard, runTitle: defaultTitle, available: true };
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
    const runStatus = parseStatus(typeof status === 'string' ? status : null);
    return {
      studies: Object.entries(studies ?? {})
        .flatMap(([id, raw]) => {
          const row = typeof raw === 'string' ? parse(raw) : null;
          if (!row || !text(row.title) || !time(row.time) || !text(row.summary)) return [];
          return [{ id, title: text(row.title), time: time(row.time), summary: text(row.summary, 2000) }];
        })
        .sort((a, b) => Date.parse(b.time) - Date.parse(a.time)),
      runTitle: active?.prefix === run ? active.title : runStatus?.title || runName || defaultTitle,
      runName: run.slice(run.indexOf(':rl:') + ':rl:'.length),
      available: true,
      status: runStatus,
      updates: spanUpdates(runUpdates),
      evalPoints: thinEvals(runEvals),
      evalRows: runEvals.slice(-tableRows).reverse(),
      best: bestEval(runEvals),
      events: list(events).map(parseEvent).filter(present).reverse(),
    };
  } catch (error) {
    console.error('Vampire Survivors RL dashboard read failed:', error);
    return { ...emptyDashboard, runTitle: requested ? runName! : defaultTitle, available: false };
  }
}
