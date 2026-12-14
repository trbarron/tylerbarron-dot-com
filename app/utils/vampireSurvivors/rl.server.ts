import { getRedisClient } from '~/utils/redis.server';
import type { RlWindow } from '~/utils/vampireSurvivors/rlWindow';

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
  reference: `${run}:reference`,
  traces: `${run}:traces`,
});
export const rlKeys = { active: '{vampire-survivors}:rl:active', runs: '{vampire-survivors}:rl:runs' };

/** Chart points and table rows kept per page load; a run can hold thousands of updates. */
const chartPoints = 150;
const tableRows = 40;
/** Max seed-scatter checkpoints and showcase-seed curves kept per page load. */
const maxSeedEvals = 24;
const maxTraceCurves = 6;
/** Runs read for the comparison, newest first. */
const maxRuns = 12;
/** Game frames per second; a run's game hours per update follow from its games, steps and frames per move. */
const framesPerSecond = 60;

/** Final outcome on one evaluation seed. */
export type RlSeedResult = {
  seed: number;
  survived: number;
  level: number;
  kills: number;
  xp: number;
};

/** One in-game sample along a showcase seed trajectory. */
export type RlTracePoint = {
  t: number;
  level: number;
  xp: number;
  kills: number;
  hp: number;
};

/** One checkpoint's trajectories across the showcase seeds. */
export type RlTraceSnapshot = {
  update: number;
  label?: string;
  time: string;
  medianSurvival: number | null;
  /** Mean survival of the evaluation at this update, the measure training selects by. */
  meanSurvival: number | null;
  isBest: boolean;
  isLatest: boolean;
  seeds: Record<string, RlTracePoint[]>;
};

/** Marks where each training version starts on the cumulative update axis. */
export type RlRunBoundary = {
  label: string;
  title: string;
  update: number;
};

/** Planner baseline on the 48 evaluation seeds plus trajectories on the 6 showcase seeds. */
export type RlReference = {
  eval: RlSeedResult[];
  showcaseSeeds: number[];
  plannerTraces: Record<string, RlTracePoint[]>;
};

/** Compact per-seed evaluation checkpoint for the 48-seed scatter plot. */
export type RlSeedEval = {
  label: string;
  update: number;
  time: string;
  medianSurvival: number | null;
  meanSurvival: number | null;
  pairedMedian: number | null;
  seeds: RlSeedResult[];
};

export type RlEval = {
  label: string;
  set: 'eval' | 'heldout';
  update: number;
  time: string;
  pairs: number;
  /** Mean survival over the seeds: what training selects checkpoints by (paired against its benchmark). */
  meanSurvival: number | null;
  refMeanSurvival: number | null;
  pairedMean: number | null;
  meanCiLow: number | null;
  meanCiHigh: number | null;
  /** What the paired numbers compare against: a checkpoint name like `v8-u2280`, or `planner`. */
  benchmark: string | null;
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
  seeds: RlSeedResult[] | null;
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
  /** The checkpoint training keeps as its best: an update of this run, or the benchmark (`update` null, `label`
   * like `v8-u2280`). */
  best: { label: string; update: number | null } | null;
};

export type RlEvent = { time: string; text: string; version?: string };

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
  /** The updates in the window, at most `chartPoints` spans. */
  updates: RlUpdateSpan[];
  /** Greedy evaluations in the window, thinned to at most `chartPoints`, always keeping the first, best and latest. */
  evalPoints: RlEval[];
  /** The latest evaluations of both seed sets, newest first. */
  evalRows: RlEval[];
  /** The evaluation of the checkpoint training keeps as its best (falls back to the highest mean). */
  best: RlEval | null;
  /** Its update on the cumulative axis, also when that checkpoint has no evaluation in this run's list. */
  bestUpdate: number | null;
  events: RlEvent[];
  /** Planner baseline on the 48 eval seeds and 6 showcase seeds, when reported. */
  reference: RlReference | null;
  /** Milestone, best, and latest trajectories on the 6 showcase seeds, oldest first. */
  traces: RlTraceSnapshot[];
  /** Greedy evaluations that include per-seed outcomes, thinned to `maxSeedEvals`, oldest first. */
  seedEvals: RlSeedEval[];
  /** Where each version (v1, v2, ...) starts on the cumulative update axis. */
  boundaries: RlRunBoundary[];
  /** The cumulative update axis and the window of it that `updates` and `evalPoints` cover. */
  axis: RlAxis;
};

/** First and latest update of the whole timeline, and the window charted (`from` exclusive, `to` inclusive). */
export type RlAxis = { first: number; latest: number; from: number; to: number };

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
  bestUpdate: null,
  events: [],
  reference: null,
  traces: [],
  seedEvals: [],
  boundaries: [],
  axis: { first: 0, latest: 0, from: 0, to: 0 },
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
    try {
      // Python's json.dumps can emit non-standard Infinity / NaN (e.g. fp16 GradScaler overflow in gradNorm).
      const sanitized = raw.replace(/([:[,]\s*)(?:-?Infinity|NaN)(?=\s*[,}\]])/g, '$1null');
      const value: unknown = JSON.parse(sanitized);
      return value && typeof value === 'object' && !Array.isArray(value) ? (value as Fields) : null;
    } catch {
      return null;
    }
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
    best: parseBest(fields.best),
  };
}

function parseBest(raw: unknown): RlStatus['best'] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const fields = raw as Fields;
  const update = num(fields.update);
  const label = text(fields.label, 40);
  return label || update !== null ? { label, update: update === null ? null : Math.round(update) } : null;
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

export function parseSeedRows(raw: unknown): RlSeedResult[] | null {
  if (!Array.isArray(raw)) return null;
  const rows: RlSeedResult[] = [];
  for (const item of raw) {
    if (!Array.isArray(item) || item.length < 4) continue;
    const seed = num(item[0]);
    const survived = num(item[1]);
    const level = num(item[2]);
    const kills = num(item[3]);
    const xp = num(item[4]) ?? 0;
    if (seed === null || survived === null || level === null || kills === null) continue;
    rows.push({
      seed: Math.round(seed),
      survived: Math.round(survived),
      level: Math.round(level),
      kills: Math.round(kills),
      xp: Math.round(xp),
    });
  }
  return rows.length ? rows : null;
}

export function parseTracePoints(raw: unknown): RlTracePoint[] {
  if (!Array.isArray(raw)) return [];
  const points: RlTracePoint[] = [];
  for (const item of raw) {
    if (!Array.isArray(item) || item.length < 5) continue;
    const t = num(item[0]);
    const level = num(item[1]);
    const xp = num(item[2]);
    const kills = num(item[3]);
    const hp = num(item[4]);
    if (t === null || level === null || xp === null || kills === null || hp === null) continue;
    points.push({
      t: Math.round(t),
      level: Math.round(level),
      xp: Math.round(xp),
      kills: Math.round(kills),
      hp: Math.round(hp),
    });
  }
  return points.sort((a, b) => a.t - b.t);
}

export function parseReference(raw: string | null): RlReference | null {
  const fields = parse(raw);
  if (!fields) return null;
  const evalRows = parseSeedRows(fields.eval) ?? [];
  const showcaseSeeds = Array.isArray(fields.showcaseSeeds)
    ? fields.showcaseSeeds
        .map(num)
        .filter(present)
        .map((s) => Math.round(s))
    : [];
  const rawTraces =
    fields.plannerTraces && typeof fields.plannerTraces === 'object' && !Array.isArray(fields.plannerTraces)
      ? (fields.plannerTraces as Fields)
      : {};
  const plannerTraces: Record<string, RlTracePoint[]> = {};
  for (const [seedKey, rawPts] of Object.entries(rawTraces)) {
    const pts = parseTracePoints(rawPts);
    if (pts.length) plannerTraces[seedKey] = pts;
  }
  if (!evalRows.length && !showcaseSeeds.length) return null;
  return { eval: evalRows, showcaseSeeds, plannerTraces };
}

/** Parses `{prefix}:traces` hash entries, merges duplicate updates (`best`/`latest` matching a milestone),
 * and thins to at most `limit` curves while always keeping first, best and latest. */
export function parseTraceSnapshots(
  rawHash: Record<string, string> | null | undefined,
  limit = maxTraceCurves,
): RlTraceSnapshot[] {
  if (!rawHash) return [];
  const byUpdate = new Map<number, RlTraceSnapshot>();
  for (const [field, raw] of Object.entries(rawHash)) {
    const fields = parse(raw);
    const updateVal = num(fields?.update);
    const rawSeeds =
      fields?.seeds && typeof fields.seeds === 'object' && !Array.isArray(fields.seeds)
        ? (fields.seeds as Fields)
        : null;
    if (updateVal === null || !rawSeeds) continue;
    const seeds: Record<string, RlTracePoint[]> = {};
    for (const [seedKey, rawPts] of Object.entries(rawSeeds)) {
      const pts = parseTracePoints(rawPts);
      if (pts.length) seeds[seedKey] = pts;
    }
    if (!Object.keys(seeds).length) continue;
    const u = Math.round(updateVal);
    const existing = byUpdate.get(u);
    const isBest = field === 'best' || Boolean(existing?.isBest);
    const isLatest = field === 'latest' || Boolean(existing?.isLatest);
    byUpdate.set(u, {
      update: u,
      time: time(fields?.time) || existing?.time || '',
      medianSurvival: num(fields?.medianSurvival) ?? existing?.medianSurvival ?? null,
      meanSurvival: num(fields?.meanSurvival) ?? existing?.meanSurvival ?? null,
      isBest,
      isLatest,
      seeds,
    });
  }
  const ordered = Array.from(byUpdate.values()).sort((a, b) => a.update - b.update);
  if (ordered.length <= limit) return ordered;
  const keep = new Set<number>([0, ordered.length - 1]);
  const bestIdx = ordered.findIndex((s) => s.isBest);
  if (bestIdx >= 0) keep.add(bestIdx);
  const latestIdx = ordered.findIndex((s) => s.isLatest);
  if (latestIdx >= 0) keep.add(latestIdx);
  const remaining = limit - keep.size;
  if (remaining > 0) {
    for (let i = 1; i <= remaining; i++) {
      const idx = Math.round((i * (ordered.length - 1)) / (remaining + 1));
      keep.add(idx);
    }
  }
  return ordered.filter((_, idx) => keep.has(idx));
}

export function thinSeedEvals(evals: RlEval[], limit = maxSeedEvals, best?: RlEval | null): RlSeedEval[] {
  const withSeeds = evals.filter(
    (entry): entry is RlEval & { seeds: RlSeedResult[] } =>
      entry.set === 'eval' && entry.seeds !== null && entry.seeds.length > 0,
  );
  if (!withSeeds.length) return [];
  const kept = thinEvals(withSeeds, limit, best) as (RlEval & { seeds: RlSeedResult[] })[];
  return kept.map((entry) => ({
    label: entry.label,
    update: entry.update,
    time: entry.time,
    medianSurvival: entry.medianSurvival,
    meanSurvival: entry.meanSurvival,
    pairedMedian: entry.pairedMedian,
    seeds: entry.seeds,
  }));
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
    meanSurvival: num(fields.meanSurvival),
    refMeanSurvival: num(fields.refMeanSurvival),
    pairedMean: num(fields.pairedMean),
    meanCiLow: num(fields.meanCiLow),
    meanCiHigh: num(fields.meanCiHigh),
    benchmark: text(fields.benchmark, 40) || null,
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
    seeds: parseSeedRows(fields.seeds),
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

/** The greedy evaluation with the highest mean survival, as training selects; the earliest wins a tie. All runs
 * evaluate on the same seeds, so means compare across runs. */
export function bestEval(evals: RlEval[]): RlEval | null {
  return evals.reduce<RlEval | null>(
    (top, entry) =>
      entry.set === 'eval' &&
      entry.meanSurvival !== null &&
      (top === null || entry.meanSurvival > (top.meanSurvival ?? -Infinity))
        ? entry
        : top,
    null,
  );
}

/** At most `limit` greedy evaluations spread evenly over the run, always keeping the first, best and latest. */
export function thinEvals(evals: RlEval[], limit = chartPoints, keepBest?: RlEval | null): RlEval[] {
  const greedy = evals.filter((entry) => entry.set === 'eval');
  if (greedy.length <= limit) return greedy;
  const keep = new Set(
    Array.from({ length: limit - 1 }, (_, i) => Math.round((i * (greedy.length - 1)) / (limit - 2))),
  );
  const best = keepBest === undefined ? bestEval(greedy) : keepBest;
  if (best && greedy.includes(best)) keep.add(greedy.indexOf(best));
  return greedy.filter((_, index) => keep.has(index));
}

/** The run named by the `active` key, if it names a valid run prefix. */
export function parseActiveRun(raw: string | null): { prefix: string; title: string } | null {
  const fields = parse(raw);
  const run = text(fields?.prefix, 80);
  const title = text(fields?.title, 80).trim();
  return /^\{vampire-survivors\}:rl:[a-z0-9-]+:v\d+$/.test(run) && title ? { prefix: run, title } : null;
}

export function dashboardRunNames(registered: string[], activePrefix: string | null): string[] {
  const active = activePrefix?.slice(activePrefix.indexOf(':rl:') + ':rl:'.length);
  const names = registered.filter((name) => runPrefix(name) !== null && name !== active);
  const compare = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });
  names.sort(compare);
  if (!active || !runPrefix(active)) return names.slice(-maxRuns);
  return [...names.slice(1 - maxRuns), active].sort(compare);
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

export type RlRunBundle = {
  name: string;
  status: RlStatus | null;
  updates: RlUpdate[];
  evals: RlEval[];
  events: RlEvent[];
  studies: { id: string; title: string; time: string; summary: string }[];
  reference: RlReference | null;
  traces: RlTraceSnapshot[];
};

const shortVersion = (name: string) => name.match(/:(v\d+)$/)?.[1] ?? name;

/** The cumulative update of the active run's best checkpoint: its own update, or for a benchmark (`v8-u2280`) the
 * named version's offset plus that update. Null when the run reports no best. */
function trainerBestUpdate(bundle: RlRunBundle, boundaries: RlRunBoundary[]): number | null {
  const reported = bundle.status?.best;
  if (!reported) return null;
  const own = boundaries.find((b) => b.label === shortVersion(bundle.name));
  if (reported.update !== null) return own ? own.update + reported.update : null;
  const named = /^(v\d+)-u(\d+)$/.exec(reported.label);
  const base = named ? boundaries.find((b) => b.label === named[1]) : null;
  return named && base ? base.update + Number(named[2]) : null;
}

/** Stitches multiple sequential PPO versions (v1..vN) onto one continuous cumulative update axis. The charts'
 * updates and evaluations cover only `range` of it; the table, best evaluation and log cover everything. */
export function combineRlRuns(
  bundles: RlRunBundle[],
  active?: { prefix: string; title: string } | null,
  range: RlWindow = { size: null, end: null },
): RlDashboard {
  const ordered = [...bundles]
    .filter((b) => b.status || b.updates.length || b.evals.length || b.events.length || b.traces.length)
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  if (!ordered.length) return { ...emptyDashboard, runTitle: active?.title || defaultTitle, available: true };

  const multi = ordered.length > 1;
  const boundaries: RlRunBoundary[] = [];
  const allUpdates: RlUpdate[] = [];
  const allEvals: RlEval[] = [];
  const allEvents: RlEvent[] = [];
  const allTraces: RlTraceSnapshot[] = [];
  const allStudies: { id: string; title: string; time: string; summary: string }[] = [];
  let reference: RlReference | null = null;

  let offset = 0;
  let totalUpdates = 0;
  let totalGames = 0;
  let totalHours = 0;
  let earliestStart = '';

  for (const bundle of ordered) {
    const ver = shortVersion(bundle.name);
    const title = bundle.status?.title || bundle.name;
    boundaries.push({ label: ver, title, update: offset });

    const maxUpdate = Math.max(
      bundle.status?.update ?? 0,
      bundle.updates.length ? bundle.updates[bundle.updates.length - 1].update : 0,
      bundle.evals.reduce((hi, entry) => Math.max(hi, entry.update), 0),
    );

    if (bundle.status) {
      totalUpdates += bundle.status.update;
      totalGames += bundle.status.gamesPlayed;
      totalHours += bundle.status.gameHours;
      if (
        bundle.status.startedAt &&
        (!earliestStart || Date.parse(bundle.status.startedAt) < Date.parse(earliestStart))
      ) {
        earliestStart = bundle.status.startedAt;
      }
    }

    for (const u of bundle.updates) {
      allUpdates.push({ ...u, update: u.update + offset });
    }
    for (const entry of bundle.evals) {
      const baseLabel = entry.label || `u${entry.update}`;
      allEvals.push({
        ...entry,
        update: entry.update + offset,
        label: multi ? `${ver} ${baseLabel}` : baseLabel,
      });
    }
    for (const ev of bundle.events) {
      allEvents.push(multi ? { ...ev, version: ver } : ev);
    }
    const evalMeans = new Map(
      bundle.evals.flatMap((entry) =>
        entry.set === 'eval' && entry.meanSurvival !== null ? [[entry.update, entry.meanSurvival]] : [],
      ),
    );
    for (const tr of bundle.traces) {
      allTraces.push({
        ...tr,
        meanSurvival: tr.meanSurvival ?? evalMeans.get(tr.update) ?? null,
        update: tr.update + offset,
        label: multi ? `${ver} u${tr.update}` : `u${tr.update}`,
        isBest: false,
        isLatest: false,
      });
    }
    for (const study of bundle.studies) {
      allStudies.push({ ...study, id: `${bundle.name}:${study.id}` });
    }
    if (bundle.reference) reference = bundle.reference;
    offset += maxUpdate;
  }

  const activeName = active?.prefix ? active.prefix.slice(active.prefix.indexOf(':rl:') + ':rl:'.length) : null;
  const activeBundle = (activeName ? ordered.find((b) => b.name === activeName) : null) ?? ordered[ordered.length - 1];

  // The best is the checkpoint the active run's trainer keeps (its paired mean against the benchmark), so the page
  // and training agree. Without one, fall back to the evaluation with the highest mean.
  const bestUpdate = trainerBestUpdate(activeBundle, boundaries);
  const best =
    bestUpdate === null
      ? bestEval(allEvals)
      : (allEvals.find((entry) => entry.set === 'eval' && entry.update === bestUpdate) ?? null);

  // Deduplicate merged traces by cumulative update, mark best & latest, and thin to `maxTraceCurves`.
  const traceByUpdate = new Map<number, RlTraceSnapshot>();
  for (const tr of allTraces) traceByUpdate.set(tr.update, tr);
  const sortedTraces = Array.from(traceByUpdate.values()).sort((a, b) => a.update - b.update);
  if (sortedTraces.length) {
    const bestTrace = sortedTraces.find((tr) => tr.update === (bestUpdate ?? best?.update));
    if (bestTrace) bestTrace.isBest = true;
    sortedTraces[sortedTraces.length - 1].isLatest = true;
  }
  let traces = sortedTraces;
  if (sortedTraces.length > maxTraceCurves) {
    const keep = new Set<number>([0, sortedTraces.length - 1]);
    const bestIdx = sortedTraces.findIndex((s) => s.isBest);
    if (bestIdx >= 0) keep.add(bestIdx);
    const remaining = maxTraceCurves - keep.size;
    for (let i = 1; i <= remaining; i++) {
      keep.add(Math.round((i * (sortedTraces.length - 1)) / (remaining + 1)));
    }
    traces = sortedTraces.filter((_, idx) => keep.has(idx));
  }

  const latest = Math.max(allUpdates.at(-1)?.update ?? 0, ...allEvals.map((entry) => entry.update));
  const first = Math.min(allUpdates[0]?.update ?? latest, ...allEvals.map((entry) => entry.update));
  const to = range.end === null ? latest : Math.min(latest, Math.max(first, range.end));
  const from = range.size === null ? first - 1 : Math.max(first - 1, to - range.size);
  const inWindow = (update: number) => update > from && update <= to;

  const baseStatus = activeBundle.status ?? [...ordered].reverse().find((b) => b.status)?.status ?? null;
  const combinedStatus: RlStatus | null = baseStatus
    ? {
        ...baseStatus,
        update: totalUpdates,
        gamesPlayed: totalGames,
        gameHours: totalHours,
        startedAt: earliestStart || baseStatus.startedAt,
      }
    : null;

  return {
    studies: allStudies.sort((a, b) => Date.parse(b.time) - Date.parse(a.time)),
    runTitle: (activeBundle.name === activeName && active?.title) || activeBundle.status?.title || defaultTitle,
    runName: activeBundle.name,
    available: true,
    status: combinedStatus,
    updates: spanUpdates(allUpdates.filter((u) => inWindow(u.update))),
    evalPoints: thinEvals(
      allEvals.filter((entry) => inWindow(entry.update)),
      chartPoints,
      best,
    ).map((entry) => ({
      ...entry,
      seeds: null,
    })),
    evalRows: allEvals
      .slice(-tableRows)
      .reverse()
      .map((entry) => ({ ...entry, seeds: null })),
    best,
    bestUpdate: bestUpdate ?? best?.update ?? null,
    events: allEvents.sort((a, b) => Date.parse(b.time) - Date.parse(a.time)).slice(0, 40),
    reference,
    traces,
    seedEvals: thinSeedEvals(allEvals, maxSeedEvals, best),
    boundaries,
    axis: { first, latest, from, to },
  };
}

export async function readRlDashboard(range?: RlWindow): Promise<RlDashboard> {
  try {
    const redis = getRedisClient();
    const [rawActive, rawRunsHash] = await Promise.all([redis.get(rlKeys.active), redis.hgetall(rlKeys.runs)]);
    const active = parseActiveRun(rawActive);
    const names = dashboardRunNames(Object.keys(rawRunsHash ?? {}), active?.prefix ?? null);
    if (!names.length) return { ...emptyDashboard, runTitle: active?.title || defaultTitle, available: true };

    const multi = redis.multi();
    for (const name of names) {
      const keys = runKeys(runPrefix(name)!);
      multi
        .get(keys.status)
        .lrange(keys.updates, 0, -1)
        .lrange(keys.evals, 0, -1)
        .lrange(keys.events, -40, -1)
        .hgetall(keys.studies)
        .get(keys.reference)
        .hgetall(keys.traces);
    }
    const replies = ((await multi.exec()) ?? []).map(([error, value]) => (error ? null : value));
    const list = (value: unknown) =>
      Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

    const bundles: RlRunBundle[] = names.map((name, i) => {
      const base = i * 7;
      const rawStatus = replies[base];
      const rawUpdates = replies[base + 1];
      const rawEvals = replies[base + 2];
      const rawEvents = replies[base + 3];
      const rawStudies = replies[base + 4];
      const rawReference = replies[base + 5];
      const rawTraces = replies[base + 6];
      const studiesObj =
        rawStudies && typeof rawStudies === 'object' && !Array.isArray(rawStudies)
          ? (rawStudies as Record<string, string>)
          : {};
      const tracesObj =
        rawTraces && typeof rawTraces === 'object' && !Array.isArray(rawTraces)
          ? (rawTraces as Record<string, string>)
          : null;
      return {
        name,
        status: parseStatus(typeof rawStatus === 'string' ? rawStatus : null),
        updates: list(rawUpdates).map(parseUpdate).filter(present),
        evals: list(rawEvals).map(parseEval).filter(present),
        events: list(rawEvents).map(parseEvent).filter(present),
        studies: Object.entries(studiesObj).flatMap(([id, raw]) => {
          const row = typeof raw === 'string' ? parse(raw) : null;
          if (!row || !text(row.title) || !time(row.time) || !text(row.summary)) return [];
          return [{ id, title: text(row.title), time: time(row.time), summary: text(row.summary, 2000) }];
        }),
        reference: parseReference(typeof rawReference === 'string' ? rawReference : null),
        traces: parseTraceSnapshots(tracesObj, 20),
      };
    });

    return combineRlRuns(bundles, active, range);
  } catch (error) {
    console.error('Vampire Survivors RL dashboard read failed:', error);
    return { ...emptyDashboard, runTitle: defaultTitle, available: false };
  }
}
