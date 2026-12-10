import { useRef, useState, type PointerEvent } from 'react';
import {
  data,
  Link,
  useLoaderData,
  useNavigation,
  useRevalidator,
  useSearchParams,
  type LoaderFunctionArgs,
} from 'react-router';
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
  type learnerMetrics,
  type RlAxis,
  type RlEval,
  type RlRunBoundary,
  type RlSeedEval,
  type RlTracePoint,
  type RlTraceSnapshot,
  type RlUpdateSpan,
} from '~/utils/vampireSurvivors/rl.server';
import { parseWindow, windowParams, type RlWindow } from '~/utils/vampireSurvivors/rlWindow';

const title = 'Vampire Survivors RL';
const description = 'A Vampire Survivors policy trained with PPO in a Rust port of the game.';
const number = new Intl.NumberFormat('en-US');
const staleMinutes = 30;

export function meta() {
  return buildMeta({ title, description, path: '/vampire-survivors/rl' });
}

export const headers = () => ({ 'Cache-Control': 'no-store' });

export async function loader({ request }: LoaderFunctionArgs) {
  const range = parseWindow(new URL(request.url).searchParams);
  const dashboard = await readRlDashboard(range);
  return data({ ...dashboard, range, now: Date.now() }, { headers: headers() });
}

function clock(seconds: number | null) {
  if (seconds === null) return '—';
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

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

/** One series over updates: a 2px line and square markers you can focus. */
function LineChart({
  points,
  name,
  yLabel,
  format,
  boundaries = [],
}: {
  points: Point[];
  name: string;
  yLabel: string;
  format: (value: number) => string;
  boundaries?: RlRunBoundary[];
}) {
  const [selected, select] = useState(points.length - 1);
  if (!points.length) return <p className="m-0 p-4 text-sm">No data yet.</p>;
  const values = points.map((p) => p.y);
  const step = niceTimeStep(Math.max(60, Math.max(...values) - Math.min(...values)), 4);
  const yMin = Math.max(0, Math.floor(Math.min(...values) / step) * step);
  const yMax = Math.max(yMin + step, Math.ceil(Math.max(...values) / step) * step);
  const xMin = points[0].x;
  const xMax = Math.max(xMin + 1, points[points.length - 1].x);
  const left = (x: number) => (100 * (x - xMin)) / (xMax - xMin);
  const bottom = (y: number) => (100 * (y - yMin)) / (yMax - yMin);
  const ticks = Array.from({ length: Math.round((yMax - yMin) / step) + 1 }, (_, i) => yMin + i * step);
  const xTicks = Array.from(new Set([xMin, Math.round((xMin + xMax) / 2), xMax]));
  const visibleBoundaries = boundaries.filter((b) => b.update > xMin && b.update < xMax);
  const labelledDesktop = new Set<string>();
  const labelledMobile = new Set<string>();
  let lastDesktopPct = -10;
  let lastMobilePct = -10;
  for (const b of visibleBoundaries) {
    const pct = left(b.update);
    if (pct - lastDesktopPct >= 4.5) {
      labelledDesktop.add(b.label);
      lastDesktopPct = pct;
    }
    if (pct - lastMobilePct >= 9) {
      labelledMobile.add(b.label);
      lastMobilePct = pct;
    }
  }
  const activeIndex = selected < 0 ? points.length - 1 : Math.min(selected, points.length - 1);
  const point = points[activeIndex];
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
        {visibleBoundaries.map((b) => {
          const pct = left(b.update);
          const nearRight = pct > 92;
          return (
            <div
              key={b.label}
              aria-hidden="true"
              className="absolute inset-y-0 border-l border-dashed border-gray-300"
              style={{ left: `${pct}%` }}
            >
              {labelledDesktop.has(b.label) && (
                <span
                  className={`absolute top-0.5 bg-white/90 px-0.5 font-mono text-[9px] text-gray-500 ${nearRight ? 'right-1' : 'left-1'} ${labelledMobile.has(b.label) ? '' : 'hidden sm:inline'}`}
                >
                  {b.label}
                </span>
              )}
            </div>
          );
        })}
        {xTicks.map((x) => (
          <span
            key={x}
            aria-hidden="true"
            className="absolute top-full mt-1 -translate-x-1/2 font-mono text-[10px] whitespace-nowrap"
            style={{ left: `${left(x)}%` }}
          >
            {boundaries.length ? versionUpdate(boundaries, x) : number.format(x)}
          </span>
        ))}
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

/** A cumulative update as its version's own number, like `v8 u2920` (an update that ends a version belongs to it). */
function versionUpdate(boundaries: RlRunBoundary[], update: number): string {
  let base: RlRunBoundary | null = null;
  for (const b of boundaries) {
    if (b.update < update || (base === null && b.update <= update)) base = b;
    else break;
  }
  return base ? `${base.label} u${update - base.update}` : `u${update}`;
}

/** `v8 u2915–u2920`, or `v7 u950–v8 u20` across versions. */
function versionRange(boundaries: RlRunBoundary[], from: number, to: number): string {
  const a = versionUpdate(boundaries, from);
  const b = versionUpdate(boundaries, to);
  if (from === to) return a;
  const [va] = a.split(' ');
  const [vb, ub] = b.split(' ');
  return va === vb && ub ? `${a}–${ub}` : `${a}–${b}`;
}

/** Checkpoint names as the page writes them: `v8-u2280` becomes `v8 u2280`. */
const checkpointName = (text: string) => text.replace(/\bv(\d+)-u(\d+)\b/g, 'v$1 u$2');

/** Log text in the page's formats: checkpoint names, and survival in m:ss. */
const tidyEvent = (text: string) =>
  checkpointName(
    text
      .replace(/,\s*[+-]?\d+(?:\.\d+)?\s*s\s+against\s+the\s+planner/g, '')
      .replace(/\bupdate (\d+)\b/g, 'u$1')
      .replace(
        /\b(mean|median) (\d+(?:\.\d+)?) s\b/g,
        (_, kind: string, sec: string) => `${kind} ${clock(Number(sec))}`,
      ),
  );

/** `+3.6 s [−40.1, +48.0] vs v8 u2280`: the paired mean (and its interval when recorded) against the benchmark. */
function versus(entry: RlEval) {
  const signed = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)}`;
  const interval =
    entry.meanCiLow !== null && entry.meanCiHigh !== null
      ? ` [${signed(entry.meanCiLow)}, ${signed(entry.meanCiHigh)}]`
      : '';
  return `${signed(entry.pairedMean ?? 0)} s${interval} vs ${checkpointName(entry.benchmark ?? 'planner')}`;
}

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
function LearningCurves({ updates, boundaries = [] }: { updates: RlUpdateSpan[]; boundaries?: RlRunBoundary[] }) {
  const [selected, select] = useState<number | null>(null);
  const shown = diagnostics.filter((d) => updates.some((update) => update.metrics[d.key] !== undefined));
  if (!updates.length || !shown.length) return <p className="m-0 p-4 text-sm">No data yet.</p>;
  const index = selected === null ? updates.length - 1 : Math.min(selected, updates.length - 1);
  const current = updates[index];
  const xMin = updates[0].last;
  const xMax = Math.max(xMin + 1, updates[updates.length - 1].last);
  const left = (x: number) => (100 * (x - xMin)) / (xMax - xMin);
  const visibleBoundaries = boundaries.filter((b) => b.update > xMin && b.update < xMax);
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
                {visibleBoundaries.map((b) => (
                  <div
                    key={b.label}
                    aria-hidden="true"
                    className="absolute inset-y-0 border-l border-dashed border-gray-200"
                    style={{ left: `${left(b.update)}%` }}
                  />
                ))}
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
          aria-valuetext={versionRange(boundaries, current.first, current.last)}
          onChange={(event) => select(Number(event.target.value))}
          className="mt-1 block w-full accent-black"
        />
      </label>
      <p className="m-0 mt-2 border-2 border-black bg-gray-50 p-2 font-mono text-xs" aria-live="polite">
        {versionRange(boundaries, current.first, current.last)} · {number.format(current.games)} games
      </p>
    </div>
  );
}

function UpdateWindow({ axis, range, boundaries }: { axis: RlAxis; range: RlWindow; boundaries: RlRunBoundary[] }) {
  const [params, setParams] = useSearchParams();
  const loading = useNavigation().state === 'loading';
  // A drag in progress belongs to the window it started on: a new window (URL or data) drops it.
  const windowKey = `${axis.from}:${axis.to}:${params.toString()}`;
  const [held, setHeld] = useState<{ key: string; range: [number, number] } | null>(null);
  const draft = held && held.key === windowKey ? held.range : null;
  const setDraft = (range: [number, number] | null) => setHeld(range && { key: windowKey, range });
  const [from, to] = draft ?? [axis.from, axis.to];
  const drag = useRef<{ x: number; width: number; from: number; to: number } | null>(null);
  const span = Math.max(1, axis.latest - axis.first);
  const percent = (n: number) => (100 * (n - axis.first)) / span;
  const go = (next: RlWindow) => setParams(windowParams(params, next), { preventScrollReset: true, replace: true });
  const commit = () => {
    if (draft && (from !== axis.from || to !== axis.to))
      go({ size: to - from + 1, end: to === axis.latest ? null : to });
    else setDraft(null);
  };
  return (
    <div className="p-3 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="m-0 font-mono text-xs" aria-live="polite">
          {versionRange(boundaries, from, to)}
          {loading ? ' · loading' : ''}
        </p>
        <button
          type="button"
          className={toggleClass(range.size === null)}
          onClick={() => {
            setDraft(null);
            go({ size: null, end: null });
          }}
        >
          All
        </button>
      </div>
      <div className="relative mx-3 mt-2 h-12">
        <div className="absolute inset-x-0 top-4 h-2 bg-gray-200" />
        {/* eslint-disable react/forbid-dom-props */}
        <div
          aria-hidden="true"
          className="absolute top-1 h-8 cursor-grab touch-none border-y-[12px] border-transparent bg-black bg-clip-padding active:cursor-grabbing"
          style={{ left: percent(from) + '%', right: 100 - percent(to) + '%' }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, width: e.currentTarget.parentElement!.clientWidth, from, to };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const shift = Math.max(
              axis.first - d.from,
              Math.min(axis.latest - d.to, Math.round(((e.clientX - d.x) * span) / d.width)),
            );
            setDraft([d.from + shift, d.to + shift]);
          }}
          onPointerUp={() => {
            drag.current = null;
            commit();
          }}
          onPointerCancel={() => {
            drag.current = null;
            setDraft(null);
          }}
        />
        {(['start', 'end'] as const).map((edge) => {
          const start = edge === 'start',
            value = start ? from : to;
          return (
            <input
              key={edge}
              type="range"
              aria-label={'Window ' + edge}
              aria-valuetext={versionRange(boundaries, value, value)}
              min={axis.first}
              max={axis.latest}
              value={value}
              className="pointer-events-none absolute top-1 h-8 appearance-none bg-transparent focus:outline-none [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:cursor-ew-resize [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-7 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:cursor-ew-resize [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-black [&::-webkit-slider-thumb]:bg-white focus-visible:[&::-webkit-slider-thumb]:ring-2"
              style={{
                left: -10,
                width: 'calc(100% + 20px)',
                zIndex: start && from === to && to === axis.latest ? 2 : 1,
              }}
              onChange={(e) => {
                const n = Number(e.target.value);
                setDraft(start ? [Math.min(n, to), to] : [from, Math.max(from, n)]);
              }}
              onKeyUp={commit}
              onPointerUp={commit}
              onBlur={commit}
            />
          );
        })}
        {boundaries
          .filter((b) => b.update >= axis.first && b.update <= axis.latest)
          .map((b) => (
            <span
              key={b.label}
              className="absolute top-8 border-l border-gray-400 pl-1 font-mono text-xs"
              style={{ left: percent(b.update) + '%' }}
            >
              {b.label}
            </span>
          ))}
        {/* eslint-enable react/forbid-dom-props */}
      </div>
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

/** The waves where most games end: minute 20 and the 26:00 flower wave. */
const wallMarks = [1200, 1560];

const traceName = (snapshot: RlTraceSnapshot) => snapshot.label ?? `u${number.format(snapshot.update)}`;

function traceTag(snapshot: RlTraceSnapshot) {
  const tags: string[] = [];
  if (snapshot.isBest) tags.push('best');
  if (snapshot.isLatest) tags.push('latest');
  return `${traceName(snapshot)}${tags.length ? ` (${tags.join(' · ')})` : ''}`;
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
function ShowcaseSeeds({ seeds, traces }: { seeds: number[]; traces: RlTraceSnapshot[] }) {
  const [metric, setMetric] = useState<TraceMetric>('hp');
  const [selectedUpdate, setSelectedUpdate] = useState<number | null>(null);
  const [showAllMobile, setShowAllMobile] = useState(false);
  const [hover, setHover] = useState<{ seed: number; t: number } | null>(null);

  const seedList = (seeds.length ? seeds : Object.keys(traces[0]?.seeds ?? {}).map(Number)).slice(0, 6);
  if (!seedList.length || !traces.length) return null;

  const activeTrace =
    (selectedUpdate !== null ? traces.find((tr) => tr.update === selectedUpdate) : null) ??
    traces.find((tr) => tr.isLatest) ??
    traces[traces.length - 1] ??
    null;
  const otherTraces = activeTrace ? traces.filter((tr) => tr.update !== activeTrace.update) : [];
  const metricDef = traceMetrics.find((m) => m.key === metric) ?? traceMetrics[0];

  const allPoints: RlTracePoint[] = [];
  for (const seed of seedList) {
    const key = String(seed);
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
  const waveMarks = wallMarks.filter((sec) => sec < xMax);

  const hoverSeed = hover?.seed ?? seedList[0];
  const hoverKey = String(hoverSeed);
  const hoverRlPts = activeTrace?.seeds[hoverKey] ?? [];
  const hoverRlPt = hover ? pointAtTime(hoverRlPts, hover.t) : (hoverRlPts[hoverRlPts.length - 1] ?? null);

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
        <div className="flex flex-wrap gap-1" role="group" aria-label="Checkpoint selection">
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
            <span>Other: {otherTraces.map((tr) => traceName(tr)).join(', ')}</span>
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
              {compareTrace && compareEnd && (
                <p className="m-0 font-mono text-[10px] text-gray-600">
                  {`${traceName(compareTrace)} ${clock(compareEnd.t)} · ${metricDef.label.toLowerCase()} ${metricDef.format(compareEnd[metric])}`}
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
            ? ` · ${traceName(tr)}: ${metricDef.format(pt[metric])} ${metricDef.label.toLowerCase()} (${clock(pt.t)})`
            : '';
        })}
      </p>
    </div>
  );
}

/** 48-seed scatter plot: survival time (X) vs toggleable Level / Kills / XP (Y), with checkpoint scrubber. */
function SeedScatter({ seedEvals, bestUpdate }: { seedEvals: RlSeedEval[]; bestUpdate: number | null }) {
  const [metric, setMetric] = useState<ScatterMetric>('level');
  const [checkpointIndex, setCheckpointIndex] = useState<number | null>(null);
  const [selectedSeed, setSelectedSeed] = useState<number | null>(null);

  if (!seedEvals.length) return null;

  const bestIdx = seedEvals.findIndex((entry) => entry.update === bestUpdate);
  const idx = checkpointIndex === null ? seedEvals.length - 1 : Math.min(checkpointIndex, seedEvals.length - 1);
  const current = seedEvals[idx];
  const metricDef = scatterMetrics.find((m) => m.key === metric) ?? scatterMetrics[0];

  const allRows = seedEvals.flatMap((ev) => ev.seeds);
  const maxT = Math.max(600, ...allRows.map((row) => row.survived));
  const xStep = niceTimeStep(maxT, 4);
  const xMax = Math.max(xStep, Math.ceil(maxT / xStep) * xStep);
  const yMax = niceNumericMax(Math.max(1, ...allRows.map((row) => row[metric])), 5);
  const yTicks = [0, yMax * 0.25, yMax * 0.5, yMax * 0.75, yMax];
  const xTicks = Array.from({ length: Math.round(xMax / xStep) + 1 }, (_, i) => i * xStep);
  const waveMarks = wallMarks.filter((sec) => sec < xMax).map((sec) => ({ sec, label: clock(sec) }));

  const left = (t: number) => Math.min(100, Math.max(0, (100 * t) / xMax));
  const bottom = (val: number) => Math.min(100, Math.max(0, (100 * val) / yMax));

  const activeRow =
    (selectedSeed !== null ? current.seeds.find((row) => row.seed === selectedSeed) : null) ??
    current.seeds.reduce((top, row) => (row.survived > top.survived ? row : top), current.seeds[0]);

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
        {seedEvals.length > 1 && (
          <div className="flex flex-wrap gap-1">
            {bestIdx >= 0 && (
              <button
                type="button"
                aria-pressed={idx === bestIdx}
                onClick={() => setCheckpointIndex(bestIdx)}
                className={toggleClass(idx === bestIdx)}
              >
                Best ({seedEvals[bestIdx].label})
              </button>
            )}
            <button
              type="button"
              aria-pressed={idx === seedEvals.length - 1}
              onClick={() => setCheckpointIndex(seedEvals.length - 1)}
              className={toggleClass(idx === seedEvals.length - 1)}
            >
              Latest ({seedEvals[seedEvals.length - 1].label})
            </button>
          </div>
        )}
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
        </p>
      )}
    </div>
  );
}

export default function VampireSurvivorsRl() {
  const {
    studies,
    runTitle,
    available,
    status,
    updates,
    evalPoints,
    evalRows,
    events,
    reference,
    traces,
    seedEvals,
    bestUpdate,
    boundaries,
    axis,
    range,
    now: serverNow,
  } = useLoaderData<typeof loader>();
  const revalidator = useRevalidator();
  const [polledAt, setPolledAt] = useState(serverNow);
  // The later of the last poll and the latest loader response (a new window loads fresh data).
  const now = Math.max(polledAt, serverNow);
  const [showAllEvents, setShowAllEvents] = useState(false);
  usePolling(async () => {
    await revalidator.revalidate();
    setPolledAt(Date.now());
  }, 60_000);

  const allVersions =
    boundaries.length > 1 ? `, ${boundaries[0].label}–${boundaries[boundaries.length - 1].label}` : '';
  const stale = status ? (now - Date.parse(status.time)) / 60_000 > staleMinutes : false;
  const evalLabel = (entry: RlEval) =>
    `${entry.label} · mean ${clock(entry.meanSurvival)}${entry.pairedMean === null ? '' : ` · ${versus(entry)}`}`;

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
          title={checkpointName(runTitle)}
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
                <Stat label="Update" value={versionUpdate(boundaries, axis.latest)} />
                <Stat label={`Games${allVersions}`} value={number.format(status.gamesPlayed)} />
                <Stat label={`Game hours${allVersions}`} value={number.format(Math.round(status.gameHours))} />
              </div>
              {status.progress && (
                <div className="mt-3">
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

        {status && (
          <Panel title="Updates shown" subtitle="Applies to the two charts below.">
            <UpdateWindow axis={axis} range={range} boundaries={boundaries} />
          </Panel>
        )}

        <Panel
          title="Mean survival time"
          subtitle="Each checkpoint plays the same 48 seeds using its highest-scoring action at each decision. Training keeps the checkpoint with the highest mean."
        >
          <LineChart
            name="Mean survival time by training update"
            yLabel="Mean survival"
            format={clock}
            boundaries={boundaries}
            points={evalPoints
              .filter((entry) => entry.meanSurvival !== null)
              .map((entry) => ({
                x: entry.update,
                y: entry.meanSurvival!,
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
                      {['Policy', 'Seed set', 'Mean', 'Vs benchmark', 'Wins–losses'].map((column) => (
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
                        <td className={cell}>{clock(entry.meanSurvival)}</td>
                        <td className={cell}>{entry.pairedMean === null ? '—' : versus(entry)}</td>
                        <td className={cell}>
                          {entry.wins}–{entry.losses}
                        </td>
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
          <LearningCurves updates={updates} boundaries={boundaries} />
        </Panel>

        {traces.length > 0 && (
          <Panel title="Showcase seeds" subtitle="Six of the 48 evaluation seeds, over game time.">
            <ShowcaseSeeds seeds={reference?.showcaseSeeds ?? []} traces={traces} />
          </Panel>
        )}

        {seedEvals.length > 0 && (
          <Panel title="48-seed distribution" subtitle="Each point is one of the 48 evaluation seeds.">
            <SeedScatter seedEvals={seedEvals} bestUpdate={bestUpdate} />
          </Panel>
        )}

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
                    key={`${event.version ?? ''}:${event.time}:${event.text}`}
                    className="flex gap-3 border-b border-gray-200 px-4 py-2 last:border-b-0"
                  >
                    <time className="shrink-0 font-mono text-xs tabular-nums" dateTime={event.time}>
                      {event.time.slice(5, 16).replace('T', ' ')}
                    </time>
                    {event.version && <span className="shrink-0 font-mono text-xs font-bold">{event.version}</span>}
                    <span>{tidyEvent(event.text)}</span>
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
