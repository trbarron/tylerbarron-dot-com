import { useState, type PointerEvent } from 'react';
import { Link } from 'react-router';
import { buttonClass } from '~/components/Button';
import Footer from '~/components/Footer';
import { Navbar } from '~/components/Navbar';
import Panel from '~/components/Panel';
import VampireSurvivorsTitle from '~/components/VampireSurvivorsTitle';
import { buildMeta } from '~/utils/seo';
import training from '~/utils/vampireSurvivors/training.json';

export { cachedPageHeaders as headers } from '~/utils/cache';

const title = 'Vampire Survivors RL';
const { versions, evaluations, log } = training;
type Version = (typeof versions)[number];

const best = versions.reduce((top, v) => (v.best.mean > top.best.mean ? v : top));
const number = new Intl.NumberFormat('en-US');

export function meta() {
  return buildMeta({
    title,
    description: 'A Vampire Survivors policy trained with PPO in a Rust port of the game.',
    path: '/vampire-survivors/rl',
  });
}

function clock(seconds: number) {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** An update counted over all versions, as its version's own number: `v8 u2920`. */
function checkpoint(update: number) {
  const version = versions.filter((v) => v.start < update).at(-1)!;
  return `${version.label} u${update - version.start}`;
}

/** `+20.6 s [−16.5, +57.4] vs v11 u5480` */
function versus({ gain, interval, against }: Version['best']) {
  const signed = (value: number) => `${value < 0 ? '−' : '+'}${Math.abs(value).toFixed(1)}`;
  return `${signed(gain)} s${interval ? ` [${interval.map(signed).join(', ')}]` : ''} vs ${against}`;
}

const xMin = evaluations[0][0];
const xMax = evaluations[evaluations.length - 1][0];
const yMax = 30 * 60;
const left = (update: number) => (100 * (update - xMin)) / (xMax - xMin);
const bottom = (seconds: number) => (100 * seconds) / yMax;

function SurvivalChart() {
  const [selected, select] = useState(() => evaluations.findIndex(([update]) => update === best.best.update));
  const [update, mean] = evaluations[selected];
  const reading = `${checkpoint(update)} · mean ${clock(mean)}`;
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = xMin + ((event.clientX - box.left) / box.width) * (xMax - xMin);
    select(evaluations.reduce((near, [u], i) => (Math.abs(u - x) < Math.abs(evaluations[near][0] - x) ? i : near), 0));
  };

  return (
    <div className="p-3 sm:p-5">
      <div
        role="img"
        aria-label={`Mean survival rises from ${clock(evaluations[0][1])} to ${clock(best.best.mean)} at ${checkpoint(best.best.update)}`}
        onPointerMove={pick}
        onPointerDown={pick}
        className="relative mt-2 ml-10 h-48 cursor-crosshair touch-pan-y border-b-2 border-l-2 border-black sm:h-60"
      >
        {/* Plot coordinates come from the data. */}
        {/* eslint-disable react/forbid-dom-props */}
        {[0, 600, 1200, 1800].map((tick) => (
          <div
            key={tick}
            className="absolute w-full border-t border-dashed border-gray-200"
            style={{ bottom: `${bottom(tick)}%` }}
          >
            <span className="absolute right-full -translate-y-1/2 pr-2 font-mono text-[10px]">{clock(tick)}</span>
          </div>
        ))}
        {versions.slice(1).map((v) => (
          <div
            key={v.label}
            className="absolute inset-y-0 border-l border-dashed border-gray-300"
            style={{ left: `${left(v.start)}%` }}
          />
        ))}
        <svg className="absolute inset-0 size-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
          <polyline
            points={evaluations.map(([u, s]) => `${left(u).toFixed(2)},${(100 - bottom(s)).toFixed(2)}`).join(' ')}
            className="fill-none stroke-black"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <span
          className="absolute size-3 -translate-x-1/2 translate-y-1/2 border-2 border-white bg-black"
          style={{ left: `${left(update)}%`, bottom: `${bottom(mean)}%` }}
        />
        {/* eslint-enable react/forbid-dom-props */}
      </div>
      <label className="mt-4 ml-10 block font-mono text-xs">
        Checkpoint
        <input
          type="range"
          min={0}
          max={evaluations.length - 1}
          value={selected}
          aria-valuetext={reading}
          onChange={(event) => select(Number(event.target.value))}
          className="mt-1 block w-full accent-black"
        />
      </label>
      <p className="m-0 mt-2 border-2 border-black bg-gray-50 p-2 font-mono text-xs">{reading}</p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-2 border-black p-3">
      <p className="m-0 font-mono text-[10px] uppercase">{label}</p>
      <p className="m-0 mt-1 text-xl font-extrabold tabular-nums sm:text-2xl">{value}</p>
    </div>
  );
}

const cell = 'border-x-0 border-y border-gray-200 px-3 py-2 tabular-nums';

export default function VampireSurvivorsRl() {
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

        <Panel title="Direct-control PPO" aside={<span className="font-mono text-xs">December 4–9, 2026</span>} dark>
          <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4 sm:p-5">
            <Stat label="Highest mean survival" value={clock(best.best.mean)} />
            <Stat label="Reached by" value={checkpoint(best.best.update)} />
            <Stat label="Games" value={number.format(training.games)} />
            <Stat label="Game hours" value={number.format(training.gameHours)} />
          </div>
        </Panel>

        <Panel
          title="Mean survival time"
          subtitle="Each checkpoint plays the same 48 seeds using its highest-scoring action at each decision."
        >
          <SurvivalChart />
        </Panel>

        <Panel title="Versions" subtitle="The checkpoint with the highest mean in each.">
          <div
            className="overflow-x-auto"
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
            role="region"
            aria-label="Versions table"
          >
            <table className="w-full border-collapse border-0 text-sm">
              <thead className="border-b-2 border-black bg-gray-100 text-left font-mono text-xs uppercase">
                <tr>
                  {['Checkpoint', 'Change', 'Mean', 'Vs benchmark'].map((column) => (
                    <th key={column} scope="col" className={cell}>
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {versions.map((v) => (
                  <tr key={v.label}>
                    <th
                      className={`${cell} bg-white text-left font-semibold tracking-normal whitespace-nowrap text-black normal-case`}
                      scope="row"
                    >
                      {checkpoint(v.best.update)}
                    </th>
                    <td className={`${cell} min-w-48`}>{v.change}</td>
                    <td className={cell}>{clock(v.best.mean)}</td>
                    <td className={`${cell} whitespace-nowrap`}>{versus(v.best)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Log">
          <ol className="m-0 max-h-96 list-none overflow-y-auto p-0 text-sm">
            {log.map((event) => (
              <li
                key={`${event.time}:${event.text}`}
                className="flex gap-3 border-b border-gray-200 px-4 py-2 last:border-b-0"
              >
                <time className="shrink-0 font-mono text-xs tabular-nums" dateTime={event.time}>
                  {event.time.slice(5, 16).replace('T', ' ')}
                </time>
                <span className="shrink-0 font-mono text-xs font-bold">{event.version}</span>
                <span>{event.text}</span>
              </li>
            ))}
          </ol>
        </Panel>
      </main>
      <Footer />
    </div>
  );
}
