import { useState, type PointerEvent } from 'react';
import { data, Link, useLoaderData } from 'react-router';
import { buttonClass } from '~/components/Button';
import { ChartPoint, SHAPES, Swatch } from '~/components/ChartMarkers';
import Footer from '~/components/Footer';
import { Navbar } from '~/components/Navbar';
import Panel from '~/components/Panel';
import VampireSurvivorsTitle from '~/components/VampireSurvivorsTitle';
import { buildMeta } from '~/utils/seo';
import { readLeaderboard } from '~/utils/vampireSurvivors/leaderboard.server';
import snapshot from '~/utils/vampireSurvivors/snapshot.json';
import type { LeaderboardScore } from '~/contracts/vampireSurvivors';

const title = 'Vampire Survivors Bot Lab';
const description = 'Compare bots and humans on the original Vampire Survivors browser demo.';
const number = new Intl.NumberFormat('en-US');

export function meta() {
  return buildMeta({ title, description, path: '/vampire-survivors' });
}

function clock(seconds: number) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

type Score = LeaderboardScore;

const shapes: Record<string, (typeof SHAPES)[number]> = { bot: 'circle', rl: 'triangle', human: 'diamond' };
const layers: Record<string, number> = { bot: 0, rl: 1, human: 2 };

export const headers = () => ({ 'Cache-Control': 'no-store' });

export async function loader() {
  return data(await readLeaderboard(), { headers: headers() });
}

function ScorePlot({ scores }: { scores: Score[] }) {
  const [selected, select] = useState(0);
  const score = scores[selected] ?? scores[0];
  const killsPerTick = 1000 * Math.ceil(Math.max(3000, ...scores.map((entry) => entry.kills)) / 3000);
  // Games end by 30:00, so the axis always spans the whole game.
  const survivalSteps = [0, 5, 10, 15, 20, 25, 30];
  const killSteps = [0, 1, 2, 3].map((tick) => tick * killsPerTick);
  const maxSeconds = 1800;
  const maxKills = 3 * killsPerTick;
  const ordered = scores
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => (layers[a.entry.kind] ?? 2) - (layers[b.entry.kind] ?? 2));

  const pick = (event: PointerEvent<HTMLDivElement>, cycleStack: boolean) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width || !box.height || !scores.length) return;
    const px = event.clientX - box.left;
    const py = event.clientY - box.top;
    const distance = (entry: Score) => {
      const dx = (entry.time / maxSeconds) * box.width - px;
      const dy = (1 - entry.kills / maxKills) * box.height - py;
      return Math.hypot(dx, dy);
    };
    let bestIndex = 0;
    let bestDist = Infinity;
    for (let i = 0; i < scores.length; i++) {
      const d = distance(scores[i]);
      if (d < bestDist) {
        bestDist = d;
        bestIndex = i;
      }
    }
    if (!cycleStack && bestDist > 28) return;
    if (cycleStack) {
      const target = scores[bestIndex];
      const stacked = scores
        .map((entry, index) => ({ entry, index }))
        .filter(({ entry }) => {
          const dx = ((entry.time - target.time) / maxSeconds) * box.width;
          const dy = ((entry.kills - target.kills) / maxKills) * box.height;
          return Math.hypot(dx, dy) <= 6;
        })
        .map(({ index }) => index);
      const current = stacked.indexOf(selected);
      if (stacked.length > 1 && current >= 0) {
        select(stacked[(current + 1) % stacked.length]);
        return;
      }
    }
    select(bestIndex);
  };

  return (
    <div className="p-3 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
        <span>Enemies defeated</span>
        <span className="flex gap-3">
          <span className="inline-flex items-center gap-1">
            <Swatch index={SHAPES.indexOf('circle')} /> Bots
          </span>
          <span className="inline-flex items-center gap-1">
            <Swatch index={SHAPES.indexOf('triangle')} muted /> RL
          </span>
          <span className="inline-flex items-center gap-1">
            <Swatch index={SHAPES.indexOf('diamond')} inverted /> Humans
          </span>
        </span>
      </div>
      <div
        role="group"
        aria-label="Survival time and enemies defeated by player"
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse') pick(event, false);
        }}
        onPointerDown={(event) => pick(event, true)}
        className="relative mx-9 mt-4 h-52 cursor-crosshair border-b-2 border-l-2 border-black sm:h-64"
      >
        {/* Plot coordinates come from the score data. */}
        {/* eslint-disable react/forbid-dom-props */}
        {killSteps.map((kills) => (
          <div
            key={kills}
            aria-hidden="true"
            className="absolute w-full border-t border-dashed border-gray-300"
            style={{ bottom: `${(100 * kills) / maxKills}%` }}
          >
            <span className="absolute right-full -translate-y-1/2 pr-2 font-mono text-[10px]">
              {kills ? `${kills / 1000}k` : '0'}
            </span>
          </div>
        ))}
        {survivalSteps.map((minutes) => (
          <span
            key={minutes}
            aria-hidden="true"
            className="absolute top-full mt-1 -translate-x-1/2 font-mono text-[10px]"
            style={{ left: `${(6000 * minutes) / maxSeconds}%` }}
          >
            {minutes}:00
          </span>
        ))}
        {ordered.map(({ entry, index }) => (
          <ChartPoint
            key={`${entry.kind}:${entry.name}`}
            label={`${entry.name}, ${clock(entry.time)}, ${number.format(entry.kills)} kills`}
            selected={index === selected}
            title={entry.name}
            onSelect={() => select(index)}
            shape={shapes[entry.kind] ?? 'diamond'}
            inverted={entry.kind === 'human'}
            muted={entry.kind === 'rl'}
            pointerEvents="none"
            left={(100 * entry.time) / maxSeconds}
            bottom={(100 * entry.kills) / maxKills}
          />
        ))}
        {/* eslint-enable react/forbid-dom-props */}
      </div>
      <p className="mt-6 mb-2 text-center font-mono text-xs">Survival time</p>
      <p className="m-0 border-2 border-black bg-gray-50 p-2 font-mono text-xs" aria-live="polite">
        {score.name} · {clock(score.time)} · {number.format(score.kills)} kills · level {score.level} ·{' '}
        {score.seedGame
          ? `mean of 192 seeds · seed ${score.seedGame.seed}: ${clock(score.seedGame.time)}`
          : `${score.mode.toLowerCase()} · seed ${score.seed ?? 'unknown'}`}
      </p>
    </div>
  );
}

const cell = 'border-x-0 border-y border-gray-200 px-3 py-2 whitespace-nowrap tabular-nums';
const header = 'border-b-2 border-black bg-gray-100 text-left font-mono text-xs uppercase';

export default function VampireSurvivors() {
  const { scores, leaderboardAvailable } = useLoaderData<typeof loader>();
  return (
    <div className="relative z-10 flex min-h-screen flex-col">
      <Navbar />
      <main className="font-neo mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 p-4 text-black">
        <header className="flex flex-col gap-4 border-4 border-black bg-white p-4 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          <VampireSurvivorsTitle title={title} />
          <div className="grid gap-2 sm:flex sm:flex-wrap lg:shrink-0">
            <a
              className={buttonClass({ variant: 'primary', size: 'sm' })}
              href="https://poncle.itch.io/vampire-survivors"
            >
              Play browser demo
            </a>
            <Link className={buttonClass({ variant: 'secondary', size: 'sm' })} to="/vampire-survivors/rl">
              RL training
            </Link>
          </div>
        </header>

        <Panel
          title="High scores"
          subtitle="Agents: mean over 192 fresh seeds (451001–451192). Humans and older bots: one game."
          dark
        >
          {!leaderboardAvailable && (
            <p className="m-0 border-b px-4 py-2 text-sm">Live player scores are unavailable.</p>
          )}
          <ScorePlot scores={scores} />
          <details className="border-t-2 border-black">
            <summary className="cursor-pointer px-4 py-2 text-sm font-semibold">Runs</summary>
            {/* Allow keyboard users to scroll the table on narrow screens. */}
            {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="High score table">
              <table className="w-full border-collapse border-0 text-sm">
                <thead className={header}>
                  <tr>
                    {[
                      'Rank',
                      'Player',
                      'Survival',
                      'Kills',
                      'Level',
                      'Measured',
                      'Seed',
                      'Seed 81404',
                      'Reached 21:00',
                      'Reached 26:00',
                    ].map((column) => (
                      <th key={column} scope="col" className={cell}>
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {scores.map((score, index) => (
                    <tr key={`${score.kind}:${score.name}`} className="border-b border-gray-200 last:border-b-0">
                      <td className={cell}>{index + 1}</td>
                      <th
                        className={`${cell} bg-white text-left font-semibold tracking-normal text-black normal-case`}
                        scope="row"
                      >
                        <span className="block max-w-28 [overflow-wrap:anywhere] whitespace-normal sm:max-w-none sm:whitespace-nowrap">
                          {score.name}
                        </span>
                      </th>
                      <td className={cell}>{clock(score.time)}</td>
                      <td className={cell}>{number.format(score.kills)}</td>
                      <td className={cell}>{score.level}</td>
                      <td className={cell}>{score.mode}</td>
                      <td className={cell}>{score.seedGame ? '—' : (score.seed ?? '—')}</td>
                      <td className={cell}>{score.seedGame ? clock(score.seedGame.time) : '—'}</td>
                      <td className={cell}>{score.reached21 === null ? '—' : `${score.reached21} of 192`}</td>
                      <td className={cell}>{score.reached26 === null ? '—' : `${score.reached26} of 192`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </Panel>

        <Panel
          title="Bot run"
          subtitle="Four bots on seed 81404. Direct PPO v11 · update 5480: 30:00, level 38, 7,690 kills."
        >
          <iframe
            className="block aspect-video w-full bg-black"
            src={`https://www.youtube.com/embed/${snapshot.youtubeId}`}
            title="Vampire Survivors bot run"
            loading="lazy"
            allow="encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </Panel>
      </main>
      <Footer />
    </div>
  );
}
