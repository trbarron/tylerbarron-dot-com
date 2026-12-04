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
  type RlRun,
  type RlUpdateSpan,
} from '~/utils/vampireSurvivors/rl.server';
import { pointNear } from '~/utils/vampireSurvivors/rlCompare';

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

/** Every run's greedy evaluations as small multiples on shared axes, each over the other runs in grey. */
function RunComparison({ runs, shown, now }: { runs: RlRun[]; shown: string | null; now: number }) {
  const [selected, select] = useState<number | null>(null);
  const xs = Array.from(new Set(runs.flatMap((run) => run.points.map((point) => point.update)))).sort((a, b) => a - b);
  const values = runs.flatMap((run) => run.points.map((point) => point.medianSurvival));
  if (!xs.length) return <p className="m-0 p-4 text-sm">No evaluations yet.</p>;
  let refSurvival: number | null = null;
  for (let i = runs.length - 1; i >= 0 && refSurvival === null; i--) {
    const pts = runs[i].points;
    for (let j = pts.length - 1; j >= 0; j--) {
      if (pts[j].refMedianSurvival !== null) {
        refSurvival = pts[j].refMedianSurvival;
        break;
      }
    }
  }
  const allValues = refSurvival === null ? values : [...values, refSurvival];
  const index = selected === null ? xs.length - 1 : Math.min(selected, xs.length - 1);
  const xMax = Math.max(1, xs[xs.length - 1]);
  const step = niceTimeStep(Math.max(60, Math.max(...allValues)), 4);
  const yMin = 0;
  const yMax = Math.max(step, Math.ceil(Math.max(...allValues) / step) * step);
  const left = (x: number) => (100 * x) / xMax;
  const bottom = (y: number) => (100 * (y - yMin)) / (yMax - yMin);
  const line = (points: { update: number; medianSurvival: number }[]) =>
    points.map((point) => `${left(point.update)},${100 - bottom(point.medianSurvival)}`).join(' ');
  const xLabel = (x: number) => `Update ${number.format(Math.round(x))}`;
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * xMax;
    select(xs.reduce((best, value, i) => (Math.abs(value - x) < Math.abs(xs[best] - x) ? i : best), 0));
  };
  return (
    <div className="p-3 sm:p-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {runs.map((run) => {
          const { points } = run;
          const point = selected === null ? (points[points.length - 1] ?? null) : pointNear(points, xs[index]);
          const first = points[0];
          const last = points[points.length - 1];
          return (
            <figure
              key={run.name}
              aria-current={run.name === shown ? 'true' : undefined}
              className={`m-0 border-2 border-black p-3 ${run.name === shown ? 'bg-gray-50' : ''}`}
            >
              <figcaption className="flex items-baseline justify-between gap-2">
                <Link to={`?run=${run.name}`} className="font-mono text-[10px] uppercase">
                  {run.name}
                </Link>
                <span className="text-lg font-extrabold tabular-nums">{point ? clock(point.medianSurvival) : '—'}</span>
              </figcaption>
              <p className="m-0 text-xs">{run.title}</p>
              <div
                role="img"
                aria-label={
                  first && last
                    ? `${run.title}: ${clock(first.medianSurvival)} at ${xLabel(first.update)}, ${clock(last.medianSurvival)} at ${xLabel(last.update)}`
                    : `${run.title}: no evaluations`
                }
                onPointerMove={pick}
                onPointerDown={pick}
                className="relative mt-2 ml-12 h-24 touch-none border-b border-l border-black"
              >
                {/* Plot coordinates come from the data. */}
                {/* eslint-disable react/forbid-dom-props */}
                <span
                  aria-hidden="true"
                  className="absolute top-0 right-full pr-1 font-mono text-[10px] leading-none whitespace-nowrap"
                >
                  {clock(yMax)}
                </span>
                <span
                  aria-hidden="true"
                  className="absolute right-full bottom-0 pr-1 font-mono text-[10px] leading-none whitespace-nowrap"
                >
                  {clock(yMin)}
                </span>
                {refSurvival !== null && (
                  <div
                    aria-hidden="true"
                    className="absolute w-full border-t border-dashed border-black"
                    style={{ bottom: `${bottom(refSurvival)}%` }}
                  >
                    <span className="absolute top-0.5 right-0 bg-white/90 px-0.5 font-mono text-[10px] leading-none">
                      Planner
                    </span>
                  </div>
                )}
                <svg
                  aria-hidden="true"
                  className="absolute inset-0 size-full overflow-visible"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                >
                  {runs.map((other) =>
                    other.name === run.name ? null : (
                      <polyline
                        key={other.name}
                        points={line(other.points)}
                        className="fill-none stroke-gray-300"
                        strokeWidth={1}
                        vectorEffect="non-scaling-stroke"
                      />
                    ),
                  )}
                  <polyline
                    points={line(points)}
                    className="fill-none stroke-black"
                    strokeWidth={2}
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                {selected !== null && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 border-l border-dashed border-gray-400"
                    style={{ left: `${left(xs[index])}%` }}
                  />
                )}
                {point && (
                  <span
                    aria-hidden="true"
                    className="absolute size-2 -translate-x-1/2 translate-y-1/2 border border-white bg-black"
                    style={{ left: `${left(point.update)}%`, bottom: `${bottom(point.medianSurvival)}%` }}
                  />
                )}
                {/* eslint-enable react/forbid-dom-props */}
              </div>
              <div aria-hidden="true" className="ml-12 flex justify-between font-mono text-[10px] leading-tight">
                <span>0</span>
                <span>{number.format(Math.round(xMax))}</span>
              </div>
              <p className="m-0 mt-1 font-mono text-[10px]">
                {point
                  ? `${xLabel(point.update)}${point.pairedMedian !== null ? ` · ${signed(point.pairedMedian)} vs planner` : ''} · level ${point.medianLevel ?? '—'}`
                  : 'No evaluation here'}
              </p>
            </figure>
          );
        })}
      </div>
      <label className="mt-4 block font-mono text-xs">
        Updates
        <input
          type="range"
          min={0}
          max={xs.length - 1}
          value={index}
          aria-valuetext={xLabel(xs[index])}
          onChange={(event) => select(Number(event.target.value))}
          className="mt-1 block w-full accent-black"
        />
      </label>
      <p className="m-0 mt-2 border-2 border-black bg-gray-50 p-2 font-mono text-xs" aria-live="polite">
        {selected === null ? 'Latest evaluation of each run' : xLabel(xs[index])}
      </p>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div className="mt-4 overflow-x-auto border-2 border-black" tabIndex={0} role="region" aria-label="Run table">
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
                'Level',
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
                  <td className={cell}>{run.best ? `${clock(run.best.medianSurvival)} at ${run.best.update}` : '—'}</td>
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
    best,
    events,
    now: serverNow,
  } = useLoaderData<typeof loader>();
  const revalidator = useRevalidator();
  const [now, setNow] = useState(serverNow);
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
                <Stat label="Best median" value={best ? clock(best.medianSurvival) : '—'} />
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
              <p className="m-0 mt-2 font-mono text-xs">
                {number.format(status.gameHours)} game hours since{' '}
                {status.startedAt ? new Date(status.startedAt).toISOString().slice(0, 10) : '—'}
              </p>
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
            <details className="border-t-2 border-black">
              <summary className="cursor-pointer px-4 py-2 text-sm font-semibold">Evaluations</summary>
              {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Evaluation table">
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

        {runs.length > 1 && (
          <Panel
            title="Runs"
            subtitle="Median survival for each run on the same 48 seeds. Grey lines are the other runs."
          >
            <RunComparison runs={runs} shown={runName} now={now} />
          </Panel>
        )}

        {studies.map((study) => (
          <Panel key={study.id} title={study.title}>
            <p className="m-0 p-4 text-sm whitespace-pre-line">{study.summary}</p>
          </Panel>
        ))}
        <Panel title="Log">
          {events.length ? (
            <ol className="m-0 list-none p-0 text-sm">
              {events.map((event) => (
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
          ) : (
            <p className="m-0 p-4 text-sm">Nothing yet.</p>
          )}
        </Panel>
      </main>
      <Footer />
    </div>
  );
}
