import { useEffect, useState, type PointerEvent } from 'react';
import { data, Link, useLoaderData, useRevalidator } from 'react-router';
import { buttonClass } from '~/components/Button';
import { ChartPoint } from '~/components/ChartMarkers';
import Footer from '~/components/Footer';
import { Navbar } from '~/components/Navbar';
import Panel from '~/components/Panel';
import VampireSurvivorsTitle from '~/components/VampireSurvivorsTitle';
import { usePolling } from '~/hooks/usePolling';
import { buildMeta } from '~/utils/seo';
import {
  readRlDashboard,
  readRlRuns,
  type learnerMetrics,
  type RlEval,
  type RlReference,
  type RlRun,
  type RlSeedEval,
  type RlSeedResult,
  type RlTracePoint,
  type RlTraceSnapshot,
  type RlUpdateSpan,
} from '~/utils/vampireSurvivors/rl.server';

const title = 'Vampire Survivors RL';
const description =
  'A Vampire Survivors policy trained with PPO in a Rust port of the game and compared with a hand-written planner.';
const number = new Intl.NumberFormat('en-US');
const staleMinutes = 30;

export function meta() {
  return buildMeta({ title, description, path: '/vampire-survivors/rl' });
}

export const headers = () => ({ 'Cache-Control': 'no-store' });

export async function loader({ request }: { request: Request }) {
  const run = new URL(request.url).searchParams.get('run');
  const [dashboard, runs] = await Promise.all([readRlDashboard(run), readRlRuns()]);
  return data({ ...dashboard, runs, now: Date.now() }, { headers: headers() });
}

function clock(seconds: number | null) {
  if (seconds === null) return '—';
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

const signed = (seconds: number | null) => (seconds === null ? '—' : `${seconds > 0 ? '+' : ''}${seconds} s`);

function ago(iso: string, now: number) {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 90) return `${minutes} min ago`;
  const hours = Math.round(minutes / 6) / 10;
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
}

const minuteSteps = [60, 120, 180, 240, 300, 600, 900];

function niceTimeStep(span: number, ticks: number) {
  const raw = span / ticks;
  return minuteSteps.find((step) => step >= raw) ?? Math.ceil(raw / 600) * 600;
}

type Point = { x: number; y: number; label: string };

/** One series over updates: a 2px line, square markers you can focus, and an optional reference line. */
function LineChart({
  points,
  name,
  yLabel,
  format,
  reference,
}: {
  points: Point[];
  name: string;
  yLabel: string;
  format: (value: number) => string;
  reference?: { value: number; label: string };
}) {
  const [selected, select] = useState(points.length - 1);
  if (!points.length) return <p className="m-0 p-4 text-sm">No data yet.</p>;
  const values = points.map((p) => p.y);
  if (reference) values.push(reference.value);
  const step = niceTimeStep(Math.max(60, Math.max(...values) - Math.min(...values)), 4);
  const yMin = Math.max(0, Math.floor(Math.min(...values) / step) * step);
  const yMax = Math.max(yMin + step, Math.ceil(Math.max(...values) / step) * step);
  const xMin = points[0].x;
  const xMax = Math.max(xMin + 1, points[points.length - 1].x);
  const left = (x: number) => (100 * (x - xMin)) / (xMax - xMin);
  const bottom = (y: number) => (100 * (y - yMin)) / (yMax - yMin);
  const ticks = Array.from({ length: Math.round((yMax - yMin) / step) + 1 }, (_, i) => yMin + i * step);
  const xTicks = Array.from(new Set([xMin, Math.round((xMin + xMax) / 2), xMax]));
  const activeIndex = selected < 0 ? points.length - 1 : Math.min(selected, points.length - 1);
  const point = points[activeIndex];
  const refLabelLeft =
    reference !== undefined &&
    Math.abs(points[0].y - reference.value) >= Math.abs(points[points.length - 1].y - reference.value);
  const refBelow = reference !== undefined && bottom(reference.value) > 85;
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width) return;
    const x = xMin + ((event.clientX - box.left) / box.width) * (xMax - xMin);
    select(points.reduce((best, p, i) => (Math.abs(p.x - x) < Math.abs(points[best].x - x) ? i : best), 0));
  };
  return (
    <div className="p-3 sm:p-5">
      <p className="m-0 mb-3 font-mono text-xs">{yLabel}</p>
      <div
        role="group"
        aria-label={name}
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse') pick(event);
        }}
        onPointerDown={pick}
        className="relative mx-10 mt-2 h-48 cursor-crosshair border-b-2 border-l-2 border-black sm:h-60"
      >
        {/* Plot coordinates come from the data. */}
        {/* eslint-disable react/forbid-dom-props */}
        {ticks.map((tick) => (
          <div
            key={tick}
            aria-hidden="true"
            className="absolute w-full border-t border-dashed border-gray-200"
            style={{ bottom: `${bottom(tick)}%` }}
          >
            <span className="absolute right-full -translate-y-1/2 pr-2 font-mono text-[10px]">{format(tick)}</span>
          </div>
        ))}
        {xTicks.map((x) => (
          <span
            key={x}
            aria-hidden="true"
            className="absolute top-full mt-1 -translate-x-1/2 font-mono text-[10px]"
            style={{ left: `${left(x)}%` }}
          >
            {x}
          </span>
        ))}
        {reference && (
          <div
            aria-hidden="true"
            className="absolute w-full border-t-2 border-dashed border-black"
            style={{ bottom: `${bottom(reference.value)}%` }}
          >
            <span
              className={`absolute bg-white/90 px-1 font-mono text-[10px] ${refBelow ? 'top-1' : '-top-5'} ${refLabelLeft ? 'left-1.5' : 'right-1.5'}`}
            >
              {reference.label}
            </span>
          </div>
        )}
        <svg
          aria-hidden="true"
          className="absolute inset-0 size-full overflow-visible"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <polyline
            points={points.map((p) => `${left(p.x)},${100 - bottom(p.y)}`).join(' ')}
            className="fill-none stroke-black"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {points.map((p, index) => (
          <ChartPoint
            key={p.x}
            label={p.label}
            selected={index === activeIndex}
            onSelect={() => select(index)}
            shape="square"
            pointerEvents="none"
            left={left(p.x)}
            bottom={bottom(p.y)}
          />
        ))}
        {/* eslint-enable react/forbid-dom-props */}
      </div>
      <p className="mt-6 mb-2 text-center font-mono text-xs">Update</p>
      <p className="m-0 border-2 border-black bg-gray-50 p-2 font-mono text-xs" aria-live="polite">
        {point.label}
      </p>
    </div>
  );
}

const span = (update: RlUpdateSpan) =>
  update.first === update.last ? `Update ${update.last}` : `Updates ${update.first}–${update.last}`;

type Diagnostic = { key: (typeof learnerMetrics)[number]; label: string; format: (value: number) => string };

/** Standard learner curves, in display order. Only the ones the run reports are drawn. */
const diagnostics: Diagnostic[] = [
  { key: 'meanScore', label: 'Return', format: (value) => value.toFixed(0) },
  { key: 'meanSurvival', label: 'Episode length', format: (value) => clock(value) },
  { key: 'meanLevel', label: 'Level reached', format: (value) => value.toFixed(1) },
  { key: 'entropyMove', label: 'Move entropy', format: (value) => value.toFixed(2) },
  { key: 'entropyUpgrade', label: 'Level-up entropy', format: (value) => value.toFixed(2) },
  { key: 'kl', label: 'Approx. KL', format: (value) => value.toFixed(4) },
  { key: 'clipFrac', label: 'Clip fraction', format: (value) => `${(value * 100).toFixed(1)}%` },
  { key: 'policyLoss', label: 'Policy loss', format: (value) => value.toPrecision(3) },
  { key: 'valueLoss', label: 'Value loss', format: (value) => value.toPrecision(3) },
  { key: 'explainedVariance', label: 'Explained variance', format: (value) => value.toFixed(2) },
  { key: 'decisionsPerSecond', label: 'Decisions per second', format: (value) => number.format(Math.round(value)) },
];

/** Small multiples over updates, one scale each, sharing one selected update. */
function LearningCurves({ updates }: { updates: RlUpdateSpan[] }) {
  const [selected, select] = useState<number | null>(null);
  const shown = diagnostics.filter((d) => updates.some((update) => update.metrics[d.key] !== undefined));
  if (!updates.length || !shown.length) return <p className="m-0 p-4 text-sm">No data yet.</p>;
  const index = selected === null ? updates.length - 1 : Math.min(selected, updates.length - 1);
  const current = updates[index];
  const xMin = updates[0].last;
  const xMax = Math.max(xMin + 1, updates[updates.length - 1].last);
  const left = (x: number) => (100 * (x - xMin)) / (xMax - xMin);
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = xMin + ((event.clientX - box.left) / box.width) * (xMax - xMin);
    select(
      updates.reduce((best, update, i) => (Math.abs(update.last - x) < Math.abs(updates[best].last - x) ? i : best), 0),
    );
  };
  return (
    <div className="p-3 sm:p-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((d) => {
          const points = updates.flatMap((update) => {
            const value = update.metrics[d.key];
            return value === undefined ? [] : [{ x: update.last, y: value }];
          });
          let low = Math.min(...points.map((point) => point.y));
          let high = Math.max(...points.map((point) => point.y));
          if (high - low < 1e-9) {
            const pad = Math.abs(high) * 0.1 || 1;
            low -= pad;
            high += pad;
          }
          const bottom = (y: number) => (100 * (y - low)) / (high - low);
          const value = current.metrics[d.key];
          const first = points[0];
          const last = points[points.length - 1];
          return (
            <figure key={d.key} className="m-0 border-2 border-black p-3">
              <figcaption className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-[10px] uppercase">{d.label}</span>
                <span className="text-lg font-extrabold tabular-nums">
                  {value === undefined ? '—' : d.format(value)}
                </span>
              </figcaption>
              <div
                role="img"
                aria-label={`${d.label}: ${d.format(first.y)} at update ${first.x}, ${d.format(last.y)} at update ${last.x}; range ${d.format(low)} to ${d.format(high)}`}
                onPointerMove={pick}
                onPointerDown={pick}
                className="relative mt-2 ml-12 h-20 touch-none border-b border-l border-black"
              >
                {/* Plot coordinates come from the data. */}
                {/* eslint-disable react/forbid-dom-props */}
                <span aria-hidden="true" className="absolute top-0 right-full pr-1 font-mono text-[10px] leading-none">
                  {d.format(high)}
                </span>
                <span
                  aria-hidden="true"
                  className="absolute right-full bottom-0 pr-1 font-mono text-[10px] leading-none"
                >
                  {d.format(low)}
                </span>
                <svg
                  aria-hidden="true"
                  className="absolute inset-0 size-full overflow-visible"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                >
                  <polyline
                    points={points.map((point) => `${left(point.x)},${100 - bottom(point.y)}`).join(' ')}
                    className="fill-none stroke-black"
                    strokeWidth={2}
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                <div
                  aria-hidden="true"
                  className="absolute inset-y-0 border-l border-dashed border-gray-400"
                  style={{ left: `${left(current.last)}%` }}
                />
                {value !== undefined && (
                  <span
                    aria-hidden="true"
                    className="absolute size-2 -translate-x-1/2 translate-y-1/2 border border-white bg-black"
                    style={{ left: `${left(current.last)}%`, bottom: `${bottom(value)}%` }}
                  />
                )}
                {/* eslint-enable react/forbid-dom-props */}
              </div>
            </figure>
          );
        })}
      </div>
      <label className="mt-4 block font-mono text-xs">
        Update
        <input
          type="range"
          min={0}
          max={updates.length - 1}
          value={index}
          aria-valuetext={span(current)}
          onChange={(event) => select(Number(event.target.value))}
          className="mt-1 block w-full accent-black"
        />
      </label>
      <p className="m-0 mt-2 border-2 border-black bg-gray-50 p-2 font-mono text-xs" aria-live="polite">
        {span(current)} · {number.format(current.games)} games
      </p>
    </div>
  );
}

const cell = 'border-x-0 border-y border-gray-200 px-3 py-2 whitespace-nowrap tabular-nums';
const header = 'border-b-2 border-black bg-gray-100 text-left font-mono text-xs uppercase';
const moreToggle =
  'font-neo mt-0.5 cursor-pointer border-0 bg-transparent p-0 text-[10px] font-bold tracking-wider text-black uppercase underline underline-offset-2 hover:bg-transparent hover:text-neutral-700';

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-2 border-black p-3">
      <p className="m-0 font-mono text-[10px] uppercase">{label}</p>
      <p className="m-0 mt-1 text-xl font-extrabold tabular-nums sm:text-2xl">{value}</p>
    </div>
  );
}

function runStatus(run: RlRun, now: number) {
  const state =
    run.phase === 'stopped'
      ? 'Stopped'
      : (now - Date.parse(run.time)) / 60_000 > staleMinutes
        ? 'No report'
        : 'Running';
  return `${state} · ${ago(run.time, now)}`;
}

type TraceMetric = 'level' | 'xp' | 'kills' | 'hp';
type ScatterMetric = 'level' | 'kills' | 'xp';

const traceMetrics: { key: TraceMetric; label: string; format: (value: number) => string }[] = [
  { key: 'level', label: 'Level', format: (value) => String(Math.round(value)) },
  { key: 'xp', label: 'XP', format: (value) => number.format(Math.round(value)) },
  { key: 'kills', label: 'Kills', format: (value) => number.format(Math.round(value)) },
  { key: 'hp', label: 'HP', format: (value) => String(Math.round(value)) },
];

const scatterMetrics: { key: ScatterMetric; label: string; format: (value: number) => string }[] = [
  { key: 'level', label: 'Level', format: (value) => String(Math.round(value)) },
  { key: 'kills', label: 'Kills', format: (value) => number.format(Math.round(value)) },
  { key: 'xp', label: 'XP', format: (value) => number.format(Math.round(value)) },
];

const toggleClass = (active: boolean) =>
  `cursor-pointer border-2 border-black px-2.5 py-1 font-mono text-xs ${
    active ? 'bg-black text-white' : 'bg-white text-black hover:bg-gray-100'
  }`;

function niceNumericMax(maxVal: number, minVal = 1) {
  const target = Math.max(minVal, maxVal);
  const mag = 10 ** Math.floor(Math.log10(target));
  const scaled = target / mag;
  const nice = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 2.5 ? 2.5 : scaled <= 5 ? 5 : 10;
  return nice * mag;
}

function traceTag(snapshot: RlTraceSnapshot) {
  const tags: string[] = [];
  if (snapshot.isBest) tags.push('best');
  if (snapshot.isLatest) tags.push('latest');
  return `u${number.format(snapshot.update)}${tags.length ? ` (${tags.join(' · ')})` : ''}`;
}

function pointAtTime(points: RlTracePoint[], t: number): RlTracePoint | null {
  if (!points.length) return null;
  let chosen = points[0];
  for (const pt of points) {
    if (pt.t <= t) chosen = pt;
    else break;
  }
  return chosen;
}

/** Six fixed evaluation seeds plotted over in-game survival time across milestone generations. */
function ShowcaseSeeds({ reference, traces }: { reference: RlReference; traces: RlTraceSnapshot[] }) {
  const [metric, setMetric] = useState<TraceMetric>('level');
  const [selectedUpdate, setSelectedUpdate] = useState<number | null>(null);
  const [showPlanner, setShowPlanner] = useState(false);
  const [showAllMobile, setShowAllMobile] = useState(false);
  const [hover, setHover] = useState<{ seed: number; t: number } | null>(null);

  const seedList = reference.showcaseSeeds.slice(0, 6);
  const hasPlannerTraces = Object.keys(reference.plannerTraces).length > 0;
  if (!seedList.length || (!traces.length && !hasPlannerTraces)) return null;

  const activeTrace =
    (selectedUpdate !== null ? traces.find((tr) => tr.update === selectedUpdate) : null) ??
    traces.find((tr) => tr.isLatest) ??
    traces[traces.length - 1] ??
    null;
  const otherTraces = activeTrace ? traces.filter((tr) => tr.update !== activeTrace.update) : [];
  const plannerVisible = showPlanner || !traces.length;
  const metricDef = traceMetrics.find((m) => m.key === metric) ?? traceMetrics[0];
  const refBySeed = new Map<number, RlSeedResult>(reference.eval.map((row) => [row.seed, row]));

  const allPoints: RlTracePoint[] = [];
  for (const seed of seedList) {
    const key = String(seed);
    if (plannerVisible && reference.plannerTraces[key]) allPoints.push(...reference.plannerTraces[key]);
    for (const tr of traces) {
      if (tr.seeds[key]) allPoints.push(...tr.seeds[key]);
    }
  }
  const maxT = Math.max(600, ...allPoints.map((pt) => pt.t));
  const xStep = niceTimeStep(maxT, 4);
  const xMax = Math.max(xStep, Math.ceil(maxT / xStep) * xStep);
  const maxY = Math.max(metric === 'hp' ? 100 : 1, ...allPoints.map((pt) => pt[metric]));
  const yMax = niceNumericMax(maxY, metric === 'hp' ? 100 : 5);

  const left = (t: number) => Math.min(100, Math.max(0, (100 * t) / xMax));
  const bottom = (val: number) => Math.min(100, Math.max(0, (100 * val) / yMax));
  const polyline = (pts: RlTracePoint[]) => pts.map((pt) => `${left(pt.t)},${100 - bottom(pt[metric])}`).join(' ');
  const waveMarks = [300, 600, 900].filter((sec) => sec < xMax);

  const hoverSeed = hover?.seed ?? seedList[0];
  const hoverKey = String(hoverSeed);
  const hoverRlPts = activeTrace?.seeds[hoverKey] ?? [];
  const hoverRefPts = reference.plannerTraces[hoverKey] ?? [];
  const hoverRlPt = hover ? pointAtTime(hoverRlPts, hover.t) : (hoverRlPts[hoverRlPts.length - 1] ?? null);
  const hoverRefPt = hover ? pointAtTime(hoverRefPts, hover.t) : (hoverRefPts[hoverRefPts.length - 1] ?? null);

  return (
    <div className="p-3 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Y-axis metric">
          {traceMetrics.map((m) => (
            <button
              key={m.key}
              type="button"
              aria-pressed={metric === m.key}
              onClick={() => setMetric(m.key)}
              className={toggleClass(metric === m.key)}
            >
              {m.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Checkpoint and reference toggles">
          {traces.map((tr) => {
            const active = activeTrace?.update === tr.update;
            return (
              <button
                key={tr.update}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedUpdate(tr.update)}
                className={toggleClass(active)}
              >
                {traceTag(tr)}
              </button>
            );
          })}
          {hasPlannerTraces && traces.length > 0 && (
            <button
              type="button"
              aria-pressed={showPlanner}
              onClick={() => setShowPlanner((prev) => !prev)}
              className={toggleClass(showPlanner)}
            >
              Show planner
            </button>
          )}
        </div>
      </div>

      <div
        aria-label="Chart legend"
        className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-2 border-black bg-gray-50 px-3 py-1.5 font-mono text-[11px]"
      >
        {activeTrace && (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-flex items-center">
              <span className="block h-0.5 w-4 bg-black" />
              <span className="block size-1.5 bg-black" />
            </span>
            <span className="font-semibold">{traceTag(activeTrace)}</span>
          </span>
        )}
        {otherTraces.length > 0 && (
          <span className="inline-flex items-center gap-1.5 text-gray-600">
            <span aria-hidden="true" className="inline-flex items-center">
              <span className="block h-0.5 w-4 bg-gray-400" />
              <span className="block size-1.5 bg-gray-400" />
            </span>
            <span>Other: {otherTraces.map((tr) => `u${number.format(tr.update)}`).join(', ')}</span>
          </span>
        )}
        {plannerVisible && hasPlannerTraces && (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-flex items-center">
              <span className="block w-4 border-t-2 border-dashed border-black" />
              <span className="block size-1.5 rounded-full border border-black bg-white" />
            </span>
            <span>Planner</span>
          </span>
        )}
        {waveMarks.length > 0 && (
          <span className="inline-flex items-center gap-1.5 text-gray-500">
            <span aria-hidden="true" className="block h-3 border-l border-dashed border-gray-400" />
            <span>{waveMarks.map(clock).join(' · ')}</span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {seedList.map((seed, seedIdx) => {
          const key = String(seed);
          const plannerPts = reference.plannerTraces[key] ?? [];
          const plannerEnd = plannerPts[plannerPts.length - 1] ?? null;
          const plannerRow = refBySeed.get(seed) ?? null;
          const activePts = activeTrace?.seeds[key] ?? [];
          const activeEnd = activePts[activePts.length - 1] ?? null;
          const compareTrace = otherTraces[0] ?? null;
          const comparePts = compareTrace?.seeds[key] ?? [];
          const compareEnd = comparePts[comparePts.length - 1] ?? null;
          const pick = (event: PointerEvent<HTMLDivElement>) => {
            const box = event.currentTarget.getBoundingClientRect();
            if (!box.width) return;
            const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
            setHover({ seed, t: Math.round(ratio * xMax) });
          };
          return (
            <figure
              key={seed}
              className={`m-0 border-2 border-black p-3 ${!showAllMobile && seedIdx >= 3 ? 'hidden sm:block' : ''}`}
            >
              <figcaption className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase">Seed {seed}</span>
                <span className="font-mono text-xs font-extrabold tabular-nums">
                  {activeEnd
                    ? `${clock(activeEnd.t)} · ${metricDef.label.toLowerCase()} ${metricDef.format(activeEnd[metric])}`
                    : '—'}
                </span>
              </figcaption>
              {(compareTrace || (plannerVisible && (plannerRow || plannerEnd))) && (
                <p className="m-0 font-mono text-[10px] text-gray-600">
                  {compareTrace && compareEnd
                    ? `u${number.format(compareTrace.update)} ${clock(compareEnd.t)} · ${metricDef.label.toLowerCase()} ${metricDef.format(compareEnd[metric])}`
                    : ''}
                  {compareTrace && compareEnd && plannerVisible && (plannerRow || plannerEnd) ? ' · ' : ''}
                  {plannerVisible && (plannerRow || plannerEnd)
                    ? `Planner ${
                        plannerRow
                          ? `${clock(plannerRow.survived)} · lv ${plannerRow.level}`
                          : `${clock(plannerEnd!.t)} · lv ${plannerEnd!.level}`
                      }`
                    : ''}
                </p>
              )}
              <div
                role="img"
                aria-label={`Seed ${seed} ${metricDef.label} over survival time`}
                onPointerMove={(event) => {
                  if (event.pointerType === 'mouse') pick(event);
                }}
                onPointerDown={pick}
                onPointerLeave={() => setHover(null)}
                className="relative mt-2 ml-10 h-28 cursor-crosshair touch-none border-b border-l border-black"
              >
                {/* Plot coordinates come from the data. */}
                {/* eslint-disable react/forbid-dom-props */}
                <span
                  aria-hidden="true"
                  className="absolute top-0 right-full pr-1 font-mono text-[10px] leading-none whitespace-nowrap"
                >
                  {metricDef.format(yMax)}
                </span>
                <span
                  aria-hidden="true"
                  className="absolute right-full bottom-0 pr-1 font-mono text-[10px] leading-none whitespace-nowrap"
                >
                  0
                </span>
                {waveMarks.map((sec) => (
                  <div
                    key={sec}
                    aria-hidden="true"
                    className="absolute inset-y-0 border-l border-dashed border-gray-200"
                    style={{ left: `${left(sec)}%` }}
                  />
                ))}
                <svg
                  aria-hidden="true"
                  className="absolute inset-0 size-full overflow-visible"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                >
                  {otherTraces.map((tr, i) => {
                    const pts = tr.seeds[key];
                    if (!pts?.length) return null;
                    const shade = i >= otherTraces.length - 1 ? 'stroke-gray-400' : 'stroke-gray-300';
                    return (
                      <polyline
                        key={tr.update}
                        points={polyline(pts)}
                        className={`fill-none ${shade}`}
                        strokeWidth={1.25}
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  })}
                  {plannerVisible && plannerPts.length > 0 && (
                    <polyline
                      points={polyline(plannerPts)}
                      className="fill-none stroke-black"
                      strokeWidth={1.5}
                      strokeDasharray="4 3"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  {activePts.length > 0 && (
                    <polyline
                      points={polyline(activePts)}
                      className="fill-none stroke-black"
                      strokeWidth={2}
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                </svg>
                {otherTraces.map((tr) => {
                  const pts = tr.seeds[key];
                  const end = pts?.[pts.length - 1];
                  if (!end) return null;
                  return (
                    <span
                      key={`end-${tr.update}`}
                      aria-hidden="true"
                      className="absolute size-1.5 -translate-x-1/2 translate-y-1/2 bg-gray-400"
                      style={{ left: `${left(end.t)}%`, bottom: `${bottom(end[metric])}%` }}
                    />
                  );
                })}
                {plannerVisible && plannerEnd && (
                  <span
                    aria-hidden="true"
                    className="absolute size-2 -translate-x-1/2 translate-y-1/2 rounded-full border border-black bg-white"
                    style={{ left: `${left(plannerEnd.t)}%`, bottom: `${bottom(plannerEnd[metric])}%` }}
                  />
                )}
                {activeEnd && (
                  <span
                    aria-hidden="true"
                    className="absolute size-2 -translate-x-1/2 translate-y-1/2 border border-white bg-black"
                    style={{ left: `${left(activeEnd.t)}%`, bottom: `${bottom(activeEnd[metric])}%` }}
                  />
                )}
                {hover && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 border-l border-dashed border-gray-500"
                    style={{ left: `${left(hover.t)}%` }}
                  />
                )}
                {/* eslint-enable react/forbid-dom-props */}
              </div>
              <div aria-hidden="true" className="ml-10 flex justify-between font-mono text-[10px] leading-tight">
                <span>0:00</span>
                <span>{clock(xMax / 2)}</span>
                <span>{clock(xMax)}</span>
              </div>
            </figure>
          );
        })}
      </div>

      {seedList.length > 3 && (
        <div className="mt-2 sm:hidden">
          <button
            type="button"
            aria-expanded={showAllMobile}
            onClick={() => setShowAllMobile((prev) => !prev)}
            className={moreToggle}
          >
            {showAllMobile ? 'Show fewer' : `Show all ${seedList.length}`}
          </button>
        </div>
      )}

      <p className="m-0 mt-3 border-2 border-black bg-gray-50 p-2 font-mono text-xs" aria-live="polite">
        Seed {hoverSeed} · {hover ? `at ${clock(hover.t)}` : 'end of game'}
        {activeTrace && hoverRlPt
          ? ` · ${traceTag(activeTrace)}: ${metricDef.format(hoverRlPt[metric])} ${metricDef.label.toLowerCase()} (${clock(hoverRlPt.t)})`
          : ''}
        {otherTraces.map((tr) => {
          const pts = tr.seeds[hoverKey] ?? [];
          const pt = hover ? pointAtTime(pts, hover.t) : (pts[pts.length - 1] ?? null);
          return pt
            ? ` · u${number.format(tr.update)}: ${metricDef.format(pt[metric])} ${metricDef.label.toLowerCase()} (${clock(pt.t)})`
            : '';
        })}
        {plannerVisible && hoverRefPt
          ? ` · Planner: ${metricDef.format(hoverRefPt[metric])} ${metricDef.label.toLowerCase()} (${clock(hoverRefPt.t)})`
          : ''}
      </p>
    </div>
  );
}

/** 48-seed scatter plot: survival time (X) vs toggleable Level / Kills / XP (Y), with checkpoint scrubber. */
function SeedScatter({ seedEvals, reference }: { seedEvals: RlSeedEval[]; reference: RlReference | null }) {
  const [metric, setMetric] = useState<ScatterMetric>('level');
  const [checkpointIndex, setCheckpointIndex] = useState<number | null>(null);
  const [showPlanner, setShowPlanner] = useState(false);
  const [selectedSeed, setSelectedSeed] = useState<number | null>(null);

  if (!seedEvals.length) return null;

  const bestIdx = seedEvals.reduce(
    (best, entry, idx) =>
      (entry.medianSurvival ?? -Infinity) > (seedEvals[best].medianSurvival ?? -Infinity) ? idx : best,
    0,
  );
  const idx = checkpointIndex === null ? seedEvals.length - 1 : Math.min(checkpointIndex, seedEvals.length - 1);
  const current = seedEvals[idx];
  const plannerRows = reference?.eval ?? [];
  const plannerBySeed = new Map<number, RlSeedResult>(plannerRows.map((row) => [row.seed, row]));
  const metricDef = scatterMetrics.find((m) => m.key === metric) ?? scatterMetrics[0];

  const allRows = showPlanner
    ? [...seedEvals.flatMap((ev) => ev.seeds), ...plannerRows]
    : seedEvals.flatMap((ev) => ev.seeds);
  const maxT = Math.max(600, ...allRows.map((row) => row.survived));
  const xStep = niceTimeStep(maxT, 4);
  const xMax = Math.max(xStep, Math.ceil(maxT / xStep) * xStep);
  const yMax = niceNumericMax(Math.max(1, ...allRows.map((row) => row[metric])), 5);
  const yTicks = [0, yMax * 0.25, yMax * 0.5, yMax * 0.75, yMax];
  const xTicks = Array.from({ length: Math.round(xMax / xStep) + 1 }, (_, i) => i * xStep);
  const waveMarks: { sec: number; label: string }[] = [
    { sec: 300, label: '5:00' },
    { sec: 600, label: '10:00' },
    { sec: 660, label: '11:00' },
    { sec: 900, label: '15:00' },
  ].filter((m) => m.sec < xMax);

  const left = (t: number) => Math.min(100, Math.max(0, (100 * t) / xMax));
  const bottom = (val: number) => Math.min(100, Math.max(0, (100 * val) / yMax));

  const activeRow =
    (selectedSeed !== null ? current.seeds.find((row) => row.seed === selectedSeed) : null) ??
    current.seeds.reduce((top, row) => (row.survived > top.survived ? row : top), current.seeds[0]);
  const pairedRef = activeRow ? (plannerBySeed.get(activeRow.seed) ?? null) : null;

  return (
    <div className="p-3 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Scatter Y-axis metric">
          {scatterMetrics.map((m) => (
            <button
              key={m.key}
              type="button"
              aria-pressed={metric === m.key}
              onClick={() => setMetric(m.key)}
              className={toggleClass(metric === m.key)}
            >
              {m.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1">
          {seedEvals.length > 1 && (
            <>
              <button
                type="button"
                aria-pressed={idx === bestIdx}
                onClick={() => setCheckpointIndex(bestIdx)}
                className={toggleClass(idx === bestIdx)}
              >
                Best ({seedEvals[bestIdx].label})
              </button>
              <button
                type="button"
                aria-pressed={idx === seedEvals.length - 1}
                onClick={() => setCheckpointIndex(seedEvals.length - 1)}
                className={toggleClass(idx === seedEvals.length - 1)}
              >
                Latest ({seedEvals[seedEvals.length - 1].label})
              </button>
            </>
          )}
          {plannerRows.length > 0 && (
            <button
              type="button"
              aria-pressed={showPlanner}
              onClick={() => setShowPlanner((prev) => !prev)}
              className={toggleClass(showPlanner)}
            >
              Show planner
            </button>
          )}
        </div>
      </div>

      <p className="m-0 mb-2 font-mono text-xs">{metricDef.label}</p>
      <div
        role="group"
        aria-label={`48-seed scatter: survival time vs ${metricDef.label} at ${current.label}`}
        className="relative mx-10 mt-2 h-60 border-b-2 border-l-2 border-black"
      >
        {/* Plot coordinates come from the data. */}
        {/* eslint-disable react/forbid-dom-props */}
        {yTicks.map((tick) => (
          <div
            key={tick}
            aria-hidden="true"
            className="absolute w-full border-t border-dashed border-gray-200"
            style={{ bottom: `${bottom(tick)}%` }}
          >
            <span className="absolute right-full -translate-y-1/2 pr-2 font-mono text-[10px]">
              {metricDef.format(tick)}
            </span>
          </div>
        ))}
        {waveMarks.map((mark) => (
          <div
            key={mark.sec}
            aria-hidden="true"
            className="absolute inset-y-0 border-l border-dashed border-gray-300"
            style={{ left: `${left(mark.sec)}%` }}
          >
            <span className="absolute top-1 left-1 bg-white/80 font-mono text-[9px] text-gray-500">{mark.label}</span>
          </div>
        ))}
        {xTicks.map((tick) => (
          <span
            key={tick}
            aria-hidden="true"
            className="absolute top-full mt-1 -translate-x-1/2 font-mono text-[10px]"
            style={{ left: `${left(tick)}%` }}
          >
            {clock(tick)}
          </span>
        ))}
        <svg
          aria-hidden="true"
          className="absolute inset-0 size-full overflow-visible"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          {showPlanner && activeRow && pairedRef && (
            <line
              x1={left(pairedRef.survived)}
              y1={100 - bottom(pairedRef[metric])}
              x2={left(activeRow.survived)}
              y2={100 - bottom(activeRow[metric])}
              className="stroke-black"
              strokeWidth={1.5}
              strokeDasharray="3 2"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {showPlanner &&
          plannerRows.map((row) => {
            const isSelected = activeRow?.seed === row.seed;
            return (
              <span
                key={`ref-${row.seed}`}
                aria-hidden="true"
                className={`pointer-events-none absolute -translate-x-1/2 translate-y-1/2 rounded-full border bg-white ${
                  isSelected ? 'z-10 size-3 border-2 border-black' : 'size-2 border-gray-400'
                }`}
                style={{ left: `${left(row.survived)}%`, bottom: `${bottom(row[metric])}%` }}
              />
            );
          })}
        {current.seeds.map((row) => {
          const isSelected = activeRow?.seed === row.seed;
          return (
            <button
              key={row.seed}
              type="button"
              aria-label={`Seed ${row.seed}: ${clock(row.survived)}, level ${row.level}, ${row.kills} kills`}
              onMouseEnter={() => setSelectedSeed(row.seed)}
              onFocus={() => setSelectedSeed(row.seed)}
              onClick={() => setSelectedSeed(row.seed)}
              className={`absolute -translate-x-1/2 translate-y-1/2 cursor-pointer border p-0 ${
                isSelected ? 'z-20 size-3 border-white bg-black ring-2 ring-black' : 'size-2 border-white bg-black/85'
              }`}
              style={{ left: `${left(row.survived)}%`, bottom: `${bottom(row[metric])}%` }}
            />
          );
        })}
        {/* eslint-enable react/forbid-dom-props */}
      </div>
      <p className="mt-6 mb-2 text-center font-mono text-xs">Survival time</p>

      {seedEvals.length > 1 && (
        <label className="mt-3 block font-mono text-xs">
          Checkpoint ({current.label})
          <input
            type="range"
            min={0}
            max={seedEvals.length - 1}
            value={idx}
            aria-valuetext={current.label}
            onChange={(event) => setCheckpointIndex(Number(event.target.value))}
            className="mt-1 block w-full accent-black"
          />
        </label>
      )}

      {activeRow && (
        <p className="m-0 mt-2 border-2 border-black bg-gray-50 p-2 font-mono text-xs" aria-live="polite">
          Seed {activeRow.seed} · {current.label}: {clock(activeRow.survived)}, lv {activeRow.level},{' '}
          {number.format(activeRow.kills)} kills, {number.format(activeRow.xp)} XP
          {showPlanner && pairedRef
            ? ` · Planner: ${clock(pairedRef.survived)}, lv ${pairedRef.level}, ${number.format(pairedRef.kills)} kills (${signed(activeRow.survived - pairedRef.survived)})`
            : ''}
        </p>
      )}
    </div>
  );
}

/** Previous training runs collapsed behind a spoiler by default (auto-open when viewing an earlier run). */
function RunHistory({ runs, shown, now }: { runs: RlRun[]; shown: string | null; now: number }) {
  const latestRun = runs[runs.length - 1];
  const earlierCount = runs.filter((run) => run.name !== latestRun?.name).length;
  const viewingEarlier = Boolean(shown && latestRun && shown !== latestRun.name);
  return (
    <details open={viewingEarlier} className="group/panel border-4 border-black bg-white">
      <summary className="group/head flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 hover:bg-black hover:text-white [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-sm font-extrabold tracking-wider uppercase">
            Previous runs <span className="font-mono">{earlierCount}</span>
          </span>
          <span className="block text-xs text-neutral-600 group-hover/head:text-white/70">
            Click a run to inspect it.
          </span>
        </span>
        <span aria-hidden="true" className="text-sm font-bold group-open/panel:rotate-180">
          ↓
        </span>
      </summary>
      <div className="border-t-4 border-black p-3 sm:p-5">
        <p className="m-0 mb-3 text-xs text-neutral-600">Median lvl is the median character level at game end.</p>
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
        <div className="overflow-x-auto border-2 border-black" tabIndex={0} role="region" aria-label="Run table">
          <table className="w-full border-collapse border-0 text-sm">
            <thead className={header}>
              <tr>
                {[
                  'Run',
                  'Move',
                  'Level shaping',
                  'Restarts',
                  'Updates',
                  'Game hours',
                  'Best',
                  'Latest',
                  'Median lvl',
                  'Status',
                ].map((column) => (
                  <th key={column} scope="col" className={cell}>
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => {
                const latest = run.points[run.points.length - 1];
                return (
                  <tr
                    key={run.name}
                    aria-current={run.name === shown ? 'true' : undefined}
                    className={`border-b border-gray-200 last:border-b-0 ${run.name === shown ? 'bg-gray-50' : ''}`}
                  >
                    <th
                      scope="row"
                      className={`${cell} bg-transparent text-left font-semibold tracking-normal text-black normal-case`}
                    >
                      <Link to={`?run=${run.name}`}>{run.name}</Link>
                    </th>
                    <td className={cell}>{run.framesPerAction ? `${(run.framesPerAction / 60).toFixed(2)} s` : '—'}</td>
                    <td className={cell}>
                      {run.levelShaping
                        ? `${run.levelShaping} × ${run.shapingTerm === 'upgrades' ? 'upgrades' : 'levels'}`
                        : 'None'}
                    </td>
                    <td className={cell}>{run.restartShare ? `${Math.round(run.restartShare * 100)}%` : 'None'}</td>
                    <td className={cell}>{number.format(run.update)}</td>
                    <td className={cell}>
                      {run.hoursPerUpdate === null ? '—' : number.format(Math.round(run.update * run.hoursPerUpdate))}
                    </td>
                    <td className={cell}>
                      {run.best ? `${clock(run.best.medianSurvival)} at ${run.best.update}` : '—'}
                    </td>
                    <td className={cell}>{latest ? clock(latest.medianSurvival) : '—'}</td>
                    <td className={cell}>{latest?.medianLevel ?? '—'}</td>
                    <td className={cell}>{runStatus(run, now)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </details>
  );
}

export default function VampireSurvivorsRl() {
  const {
    studies,
    runTitle,
    runName,
    runs,
    available,
    status,
    updates,
    evalPoints,
    evalRows,
    events,
    reference,
    traces,
    seedEvals,
    now: serverNow,
  } = useLoaderData<typeof loader>();
  const revalidator = useRevalidator();
  const [now, setNow] = useState(serverNow);
  const [showAllEvents, setShowAllEvents] = useState(false);
  usePolling(async () => {
    await revalidator.revalidate();
    setNow(Date.now());
  }, 60_000);
  useEffect(() => setNow(Date.now()), [serverNow]);

  const stale = status ? (now - Date.parse(status.time)) / 60_000 > staleMinutes : false;
  let refSurvival: number | null = null;
  for (let i = evalPoints.length - 1; i >= 0; i--) {
    if (evalPoints[i].refMedianSurvival !== null) {
      refSurvival = evalPoints[i].refMedianSurvival;
      break;
    }
  }
  const evalLabel = (entry: RlEval) =>
    `${entry.label} · median ${clock(entry.medianSurvival)} (${signed(entry.pairedMedian)} vs planner, 95% CI ${signed(entry.ciLow)} to ${signed(entry.ciHigh)}) · ${entry.wins}–${entry.ties}–${entry.losses} · 15:00 reached ${entry.reach15} vs ${entry.refReach15}`;

  return (
    <div className="relative z-10 flex min-h-screen flex-col">
      <Navbar />
      <main className="font-neo mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 p-4 text-black">
        <header className="flex flex-col gap-4 border-4 border-black bg-white p-4 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          <VampireSurvivorsTitle title={title} />
          <Link
            className={buttonClass({
              variant: 'secondary',
              size: 'sm',
              className: 'sm:self-start lg:shrink-0 lg:self-auto',
            })}
            to="/vampire-survivors"
          >
            Bot Lab
          </Link>
        </header>

        <Panel
          title={runTitle}
          dark
          aside={status && <span className="font-mono text-xs">{ago(status.time, now)}</span>}
        >
          {!available && <p className="m-0 border-b-2 border-black px-4 py-2 text-sm">Training data is unavailable.</p>}
          {available && !status && <p className="m-0 px-4 py-3 text-sm">No training reports yet.</p>}
          {status && (
            <div className="p-3 sm:p-5">
              {stale && (
                <p role="status" className="m-0 mb-3 border-2 border-black bg-gray-100 px-3 py-2 text-sm">
                  No report for {ago(status.time, now).replace(' ago', '')}.
                </p>
              )}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label="Phase" value={status.phase} />
                <Stat label="Update" value={number.format(status.update)} />
                <Stat label="Games" value={number.format(status.gamesPlayed)} />
                <Stat label="Game hours" value={number.format(Math.round(status.gameHours))} />
              </div>
              <p className="m-0 mt-3 text-sm">{status.detail}</p>
              {status.progress && (
                <div className="mt-2">
                  <div
                    role="progressbar"
                    aria-label="Games finished in this step"
                    aria-valuemin={0}
                    aria-valuemax={status.progress.expected}
                    aria-valuenow={status.progress.done}
                    className="h-3 border-2 border-black"
                  >
                    <div
                      className="h-full bg-black"
                      // eslint-disable-next-line react/forbid-dom-props -- width is the progress
                      style={{ width: `${Math.min(100, (100 * status.progress.done) / status.progress.expected)}%` }}
                    />
                  </div>
                  <p className="m-0 mt-1 font-mono text-xs">
                    {status.progress.done} of {status.progress.expected} games
                  </p>
                </div>
              )}
            </div>
          )}
        </Panel>

        <Panel
          title="Median survival time"
          subtitle="Each checkpoint plays the same 48 seeds using its highest-scoring action at each decision."
        >
          <LineChart
            name="Median survival time by training update"
            yLabel="Median survival"
            format={clock}
            reference={
              refSurvival !== null ? { value: refSurvival, label: `Planner (${clock(refSurvival)})` } : undefined
            }
            points={evalPoints
              .filter((entry) => entry.medianSurvival !== null)
              .map((entry) => ({
                x: entry.update,
                y: entry.medianSurvival!,
                label: evalLabel(entry),
              }))}
          />
          {evalRows.length > 0 && (
            <details className="group/evals border-t-2 border-black">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 text-sm font-extrabold tracking-wider uppercase hover:bg-black hover:text-white [&::-webkit-details-marker]:hidden">
                <span>
                  Evaluations <span className="font-mono">{evalRows.length}</span>
                </span>
                <span aria-hidden="true" className="text-sm font-bold group-open/evals:rotate-180">
                  ↓
                </span>
              </summary>
              <div
                className="overflow-x-auto border-t-2 border-black"
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                tabIndex={0}
                role="region"
                aria-label="Evaluation table"
              >
                <table className="w-full border-collapse border-0 text-sm">
                  <thead className={header}>
                    <tr>
                      {[
                        'Policy',
                        'Seeds',
                        'Median',
                        'Paired median',
                        '95% CI',
                        'W–T–L',
                        '15:00',
                        'Died before 10:00',
                      ].map((column) => (
                        <th key={column} scope="col" className={cell}>
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {evalRows.map((entry) => (
                      <tr
                        key={`${entry.set}:${entry.label}:${entry.time}`}
                        className="border-b border-gray-200 last:border-b-0"
                      >
                        <th
                          className={`${cell} bg-white text-left font-semibold tracking-normal text-black normal-case`}
                          scope="row"
                        >
                          {entry.label}
                        </th>
                        <td className={cell}>{entry.set === 'heldout' ? 'Held out' : 'Evaluation'}</td>
                        <td className={cell}>
                          {clock(entry.medianSurvival)} vs {clock(entry.refMedianSurvival)}
                        </td>
                        <td className={cell}>{signed(entry.pairedMedian)}</td>
                        <td className={cell}>
                          {signed(entry.ciLow)} to {signed(entry.ciHigh)}
                        </td>
                        <td className={cell}>
                          {entry.wins}–{entry.ties}–{entry.losses}
                        </td>
                        <td className={cell}>
                          {entry.reach15} vs {entry.refReach15}
                        </td>
                        <td className={cell}>{entry.deathsBefore10}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </Panel>

        <Panel
          title="Learning curves"
          subtitle="Training games per update. Return is the reward: survival seconds plus small kill and XP bonuses."
        >
          <LearningCurves updates={updates} />
        </Panel>

        {reference && (traces.length > 0 || Object.keys(reference.plannerTraces).length > 0) && (
          <Panel title="Showcase seeds" subtitle="Six fixed seeds from the 48-seed eval set over in-game time.">
            <ShowcaseSeeds reference={reference} traces={traces} />
          </Panel>
        )}

        {seedEvals.length > 0 && (
          <Panel title="48-seed distribution" subtitle="Each point is one of the 48 evaluation seeds.">
            <SeedScatter seedEvals={seedEvals} reference={reference} />
          </Panel>
        )}

        {runs.length > 1 && <RunHistory runs={runs} shown={runName} now={now} />}

        {studies.map((study) => (
          <Panel key={study.id} title={study.title}>
            <p className="m-0 p-4 text-sm whitespace-pre-line">{study.summary}</p>
          </Panel>
        ))}
        <Panel title="Log">
          {events.length ? (
            <>
              <ol className="m-0 list-none p-0 text-sm">
                {(showAllEvents ? events : events.slice(0, 3)).map((event) => (
                  <li
                    key={`${event.time}:${event.text}`}
                    className="flex gap-3 border-b border-gray-200 px-4 py-2 last:border-b-0"
                  >
                    <time className="shrink-0 font-mono text-xs tabular-nums" dateTime={event.time}>
                      {event.time.slice(5, 16).replace('T', ' ')}
                    </time>
                    <span>{event.text}</span>
                  </li>
                ))}
              </ol>
              {events.length > 3 && (
                <div className="px-4 pb-3">
                  <button
                    type="button"
                    aria-expanded={showAllEvents}
                    onClick={() => setShowAllEvents((prev) => !prev)}
                    className={moreToggle}
                  >
                    {showAllEvents ? 'Show fewer' : `Show all ${events.length}`}
                  </button>
                </div>
              )}
            </>
          ) : (
            <p className="m-0 p-4 text-sm">Nothing yet.</p>
          )}
        </Panel>
      </main>
      <Footer />
    </div>
  );
}
