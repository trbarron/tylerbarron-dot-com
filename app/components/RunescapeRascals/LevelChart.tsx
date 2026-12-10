import { useCallback, useState } from 'react';
import type { Achievement, Snapshot } from '~/utils/runescapeRascals/types';
import { DASHES, Marker, Swatch } from '~/components/ChartMarkers';
import { clock } from './format';

interface LevelChartProps {
  names: string[];
  history: Snapshot['history'];
  /** Unlocks, drawn as a running count on a second axis at the right. */
  achievements?: Achievement[];
  /** Times are only drawn in the browser, in the reader's timezone. */
  mounted: boolean;
}

const H = 180;
const M = { l: 36, r: 96, t: 8, b: 22 };
const ACH = '#737373';
/** How close, in pixels, the pointer must be to a line to pick it out. */
const NEAR = 16;
/** The line under the pointer: a character's, or the achievements count. */
type Active = { kind: 'bot'; name: string; index: number } | { kind: 'ach' };

function niceTicks(lo: number, hi: number, n: number): number[] {
  const span = hi - lo || 1;
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find((s) => span / s <= n) ?? 1000;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
  return out;
}

interface TooltipProps {
  sample: Snapshot['history'][number];
  /** Achievements unlocked by this sample's time, when the snapshot carries them. */
  unlocked: number | null;
  x: number;
  width: number;
  mounted: boolean;
}

/** The hovered sample's levels, drawn inside the SVG so it needs no inline style to place it. */
function Tooltip({ sample, unlocked, x, width, mounted }: TooltipProps) {
  const rows = Object.entries(sample.levels).sort((a, b) => b[1] - a[1]);
  const boxW = 112;
  const boxH = 20 + (rows.length + (unlocked == null ? 0 : 1)) * 14;
  const bx = Math.min(x + 12, width - M.r - boxW);
  const by = M.t + 4;
  return (
    <g pointerEvents="none">
      <rect x={bx} y={by} width={boxW} height={boxH} fill="#fff" stroke="#000" strokeWidth={2} />
      <text x={bx + 8} y={by + 14} fontFamily="IBM Plex Mono, monospace" fontSize={11}>
        {mounted ? clock(sample.t) : ''}
      </text>
      {rows.map(([n, v], k) => (
        <text key={n} x={bx + 8} y={by + 28 + k * 14} fontSize={11}>
          <tspan fontFamily="Inter, sans-serif" fontWeight={800}>
            {n.toUpperCase()}
          </tspan>
          <tspan fontFamily="IBM Plex Mono, monospace"> {v}</tspan>
        </text>
      ))}
      {unlocked != null && (
        <text x={bx + 8} y={by + 28 + rows.length * 14} fontSize={11}>
          <tspan fontFamily="Inter, sans-serif" fontWeight={800}>
            ACH
          </tspan>
          <tspan fontFamily="IBM Plex Mono, monospace"> {unlocked}</tspan>
        </text>
      )}
    </g>
  );
}

interface FocusTipProps {
  lines: string[];
  title: string;
  x: number;
  y: number;
  width: number;
}

/** What the highlighted line is: a title and a few short lines, beside the point it was read at. */
function FocusTip({ lines, title, x, y, width }: FocusTipProps) {
  const boxW = 188;
  const boxH = 24 + lines.length * 14;
  const bx = x + 14 + boxW > width - M.r ? x - 14 - boxW : x + 14;
  const by = Math.max(M.t + 2, Math.min(y - boxH / 2, H - M.b - boxH - 2));
  return (
    <g pointerEvents="none">
      <rect x={bx} y={by} width={boxW} height={boxH} fill="#fff" stroke="#000" strokeWidth={2} />
      <text x={bx + 8} y={by + 15} fontFamily="Inter, sans-serif" fontWeight={800} fontSize={11}>
        {title}
      </text>
      {lines.map((line, k) => (
        <text
          key={k}
          x={bx + 8}
          y={by + 29 + k * 14}
          fontFamily="IBM Plex Mono, monospace"
          fontSize={10}
          fill="#404040"
        >
          {line}
        </text>
      ))}
    </g>
  );
}

/**
 * A ref and the width of the element it's on (at least 320). A ref callback
 * rather than an effect, so it follows the element when the placeholder is
 * swapped for the chart.
 */
function useWidth(initial: number) {
  const [width, setWidth] = useState(initial);
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(320, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * Total level over time: one line per character, told apart by dash and marker. When the
 * snapshot has achievements, the party's running unlock count is a stepped grey line on a
 * second axis at the right.
 */
export default function LevelChart({ names, history, achievements = [], mounted }: LevelChartProps) {
  const [box, width] = useWidth(900);
  const [hover, setHover] = useState<number | null>(null);
  const [active, setActive] = useState<Active | null>(null);

  if (history.length < 2) {
    return (
      <div ref={box} className="px-4 py-6 text-center font-mono text-xs text-neutral-700 uppercase">
        Collecting data: one sample a minute
      </div>
    );
  }

  const t0 = history[0].t;
  const t1 = history[history.length - 1].t;
  const values = history.flatMap((s) => names.map((n) => s.levels[n]).filter((v): v is number => v != null));
  const lo = Math.floor(Math.min(...values) / 10) * 10;
  const hi = Math.max(lo + 10, Math.ceil(Math.max(...values) / 10) * 10);
  const X = (t: number) => M.l + ((t - t0) / (t1 - t0 || 1)) * (width - M.l - M.r);
  const Y = (v: number) => M.t + (1 - (v - lo) / (hi - lo)) * (H - M.t - M.b);

  // Achievements: how many were unlocked by time t, on its own right-hand scale.
  const unlockTimes = achievements.map((a) => a.t).sort((a, b) => a - b);
  const countAt = (t: number) => unlockTimes.filter((u) => u <= t).length;
  const hasAch = unlockTimes.length > 0;
  const aLo = Math.floor(countAt(t0) / 10) * 10;
  const aHi = Math.max(aLo + 10, Math.ceil(countAt(t1) / 10) * 10);
  const Y2 = (v: number) => M.t + (1 - (v - aLo) / (aHi - aLo)) * (H - M.t - M.b);
  const stepPts: (readonly [number, number])[] = [];
  if (hasAch) {
    let c = countAt(t0);
    stepPts.push([X(t0), Y2(c)]);
    for (const u of unlockTimes.filter((u) => u > t0 && u <= t1)) {
      stepPts.push([X(u), Y2(c)]);
      c += 1;
      stepPts.push([X(u), Y2(c)]);
    }
    stepPts.push([X(t1), Y2(c)]);
  }

  const series = names.map((n, i) => {
    const pts = history.filter((s) => s.levels[n] != null).map((s) => [X(s.t), Y(s.levels[n])] as const);
    return { n, i, pts };
  });
  // Direct labels at the line ends, nudged apart so they never overlap.
  const ends = series
    .filter((s) => s.pts.length)
    .map((s) => ({ n: s.n, y: s.pts[s.pts.length - 1][1] }))
    .sort((a, b) => a.y - b.y);
  for (let k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 12) ends[k].y = ends[k - 1].y + 12;

  const xTicks = Math.min(8, Math.max(2, Math.floor((width - M.l - M.r) / 100)));
  const tickTimes = Array.from({ length: xTicks + 1 }, (_, k) => t0 + ((t1 - t0) * k) / xTicks);
  const labels = mounted ? [...new Map(tickTimes.map((t) => [clock(t), t])).entries()] : [];
  const sample = hover == null ? null : history[hover];

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const rect = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * width;
    const py = ((e.clientY - rect.top) / rect.height) * H;
    let best = 0;
    history.forEach((s, k) => {
      if (Math.abs(X(s.t) - px) < Math.abs(X(history[best].t) - px)) best = k;
    });
    setHover(best);
    // The nearest line at that moment, if the pointer is close enough to mean it.
    const at = history[best];
    const candidates: { a: Active; y: number }[] = names.flatMap((n, i) =>
      at.levels[n] != null ? [{ a: { kind: 'bot', name: n, index: i } as Active, y: Y(at.levels[n]) }] : [],
    );
    if (hasAch) candidates.push({ a: { kind: 'ach' }, y: Y2(countAt(at.t)) });
    const near = candidates.map((c) => ({ ...c, d: Math.abs(c.y - py) })).sort((a, b) => a.d - b.d)[0];
    setActive(near && near.d <= NEAR ? near.a : null);
  };

  // Everything not under the pointer steps back while one line is picked out.
  const isActive = (kind: 'bot' | 'ach', name?: string) =>
    active?.kind === 'ach' ? kind === 'ach' : active?.kind === 'bot' && kind === 'bot' && active.name === name;
  const dim = (on: boolean) => (active && !on ? 0.18 : 1);
  const ordered = [...series].sort((a, b) => Number(isActive('bot', a.n)) - Number(isActive('bot', b.n)));
  const sortedUnlocks = [...achievements].sort((a, b) => a.t - b.t);
  const focus = (() => {
    if (!sample || !active) return null;
    if (active.kind === 'bot') {
      const v = sample.levels[active.name];
      const first = history.find((h) => h.levels[active.name] != null)?.levels[active.name] ?? v;
      return {
        x: X(sample.t),
        y: Y(v),
        title: active.name.toUpperCase(),
        lines: [
          `Total level ${v}${mounted ? ` at ${clock(sample.t)}` : ''}`,
          `${v - first >= 0 ? '+' : ''}${v - first} since the chart starts`,
          'Every skill level added up',
        ],
      };
    }
    const latest = [...sortedUnlocks].reverse().find((a) => a.t <= sample.t);
    const clip = (t: string) => (t.length > 28 ? `${t.slice(0, 27)}…` : t);
    return {
      x: X(sample.t),
      y: Y2(countAt(sample.t)),
      title: 'ACHIEVEMENTS',
      lines: [
        `${countAt(sample.t)} unlocked${mounted ? ` by ${clock(sample.t)}` : ''}`,
        latest ? `Latest: ${clip(latest.name)}` : 'None yet at this point',
        'Party total, right axis',
      ],
    };
  })();

  return (
    <div ref={box} className="relative px-2 pt-2 pb-1">
      <div className="mb-1 flex flex-wrap gap-x-4 gap-y-1 px-2 text-xs font-bold tracking-wider uppercase">
        {names.map((n, i) => (
          <span
            key={n}
            className={`inline-flex items-center gap-1 ${active && !isActive('bot', n) ? 'opacity-40' : ''} ${isActive('bot', n) ? 'underline' : ''}`}
          >
            <Swatch index={i} dashed />
            {n}
          </span>
        ))}
        {hasAch && (
          <span
            className={`inline-flex items-center gap-1 text-neutral-600 ${active && !isActive('ach') ? 'opacity-40' : ''} ${isActive('ach') ? 'underline' : ''}`}
          >
            <svg width={22} height={8} aria-hidden="true">
              <line x1={0} x2={22} y1={4} y2={4} stroke={ACH} strokeWidth={3} />
            </svg>
            achievements (right axis)
          </span>
        )}
      </div>
      <svg
        viewBox={`0 0 ${width} ${H}`}
        width="100%"
        height={H}
        role="img"
        aria-label="Total level over time for each character, with the number of achievements unlocked"
        className="block"
      >
        {niceTicks(lo, hi, 4).map((v) => (
          <g key={v}>
            <line x1={M.l} x2={width - M.r} y1={Y(v)} y2={Y(v)} stroke="#e5e5e5" />
            <text
              x={M.l - 6}
              y={Y(v) + 3}
              textAnchor="end"
              fontFamily="IBM Plex Mono, monospace"
              fontSize={10}
              fill="#404040"
            >
              {v}
            </text>
          </g>
        ))}
        {labels.map(([label, t], k) => (
          <text
            key={label}
            x={X(t)}
            y={H - 5}
            textAnchor={k === 0 ? 'start' : k === labels.length - 1 ? 'end' : 'middle'}
            fontFamily="IBM Plex Mono, monospace"
            fontSize={10}
            fill="#404040"
          >
            {label}
          </text>
        ))}
        <line x1={M.l} x2={width - M.r} y1={H - M.b} y2={H - M.b} stroke="#000" strokeWidth={2} />
        {hasAch && (
          <g opacity={dim(isActive('ach'))}>
            {niceTicks(aLo, aHi, 4).map((v) => (
              <text
                key={v}
                x={width - 4}
                y={Y2(v) + 3}
                textAnchor="end"
                fontFamily="IBM Plex Mono, monospace"
                fontSize={10}
                fill={ACH}
              >
                {v}
              </text>
            ))}
            <polygon
              points={`${stepPts.map((p) => p.join(',')).join(' ')} ${X(t1)},${H - M.b} ${X(t0)},${H - M.b}`}
              fill="#f5f5f5"
            />
            <polyline
              points={stepPts.map((p) => p.join(',')).join(' ')}
              fill="none"
              stroke={ACH}
              strokeWidth={isActive('ach') ? 4.5 : 3}
              strokeLinejoin="round"
            />
          </g>
        )}
        {ordered.map(({ n, i, pts }) =>
          pts.length ? (
            <g key={n} opacity={dim(isActive('bot', n))}>
              <polyline
                points={pts.map((p) => p.join(',')).join(' ')}
                fill="none"
                stroke="#000"
                strokeWidth={isActive('bot', n) ? 3.5 : 2}
                strokeDasharray={DASHES[i] || undefined}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <Marker index={i} x={pts[pts.length - 1][0]} y={pts[pts.length - 1][1]} r={4.5} />
            </g>
          ) : null,
        )}
        {ends.map((e) => (
          <text
            key={e.n}
            x={width - M.r + 9}
            y={e.y + 4}
            fontFamily="Inter, sans-serif"
            fontWeight={800}
            fontSize={11}
            opacity={dim(isActive('bot', e.n))}
          >
            {e.n.toUpperCase()}
          </text>
        ))}
        {sample && <line x1={X(sample.t)} x2={X(sample.t)} y1={M.t} y2={H - M.b} stroke="#000" strokeDasharray="3 3" />}
        <rect
          x={M.l}
          y={M.t}
          width={width - M.l - M.r}
          height={H - M.t - M.b}
          fill="transparent"
          onPointerMove={onMove}
          onPointerLeave={() => {
            setHover(null);
            setActive(null);
          }}
        />
        {focus && (
          <circle cx={focus.x} cy={focus.y} r={5} fill="#000" stroke="#fff" strokeWidth={2} pointerEvents="none" />
        )}
        {focus ? (
          <FocusTip lines={focus.lines} title={focus.title} x={focus.x} y={focus.y} width={width} />
        ) : (
          sample && (
            <Tooltip
              sample={sample}
              unlocked={hasAch ? countAt(sample.t) : null}
              x={X(sample.t)}
              width={width}
              mounted={mounted}
            />
          )
        )}
      </svg>
    </div>
  );
}
