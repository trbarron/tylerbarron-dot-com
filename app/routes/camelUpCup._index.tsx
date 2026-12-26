import { useCallback, useRef, useState } from 'react';
import { Link, useLoaderData, useRevalidator } from 'react-router';
import type { LoaderFunctionArgs } from 'react-router';

import { Navbar } from '../components/Navbar.js';
import Footer from '../components/Footer.js';
import Giscus from '~/components/Giscus';
import TrophyModel from '~/components/TrophyModel';
import { buildMeta } from '~/utils/seo';
import { fetchLeaderboard, fetchPendingSubmissions } from '~/utils/camelUpCup/tournament.server';
import type { Leaderboard, LeaderboardBot, PendingBot } from '~/utils/camelUpCup/types';
import { compareStanding, headToHeadTable, ratingRanges } from '~/utils/camelUpCup/strength';
import Button from '~/components/Button';
import HeadToHeadTable from '~/components/CamelUpCup/HeadToHeadTable';
import RatingChart from '~/components/CamelUpCup/RatingChart';
import { TextField } from '~/components/Field';
import Notice from '~/components/Notice';

export function meta() {
  return buildMeta({
    title: 'Camel Up Cup',
    description: 'The living Camel Up Cup: upload a Python bot and it joins the next tournament against the field.',
    path: '/camel-up-cup',
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const [board, pending] = await Promise.all([fetchLeaderboard(request), fetchPendingSubmissions()]);
  return { board, pending };
}

type SortKey = 'elo' | 'submitted' | 'wins' | 'games' | 'winPct' | 'avgCoins' | 'maxMoveMs';
type SortDir = 'asc' | 'desc';

// Lower is better for max move time; higher is better for everything else.
// Submitted defaults to newest first.
const DEFAULT_SORT_DIR: Record<SortKey, SortDir> = {
  elo: 'desc',
  submitted: 'desc',
  wins: 'desc',
  games: 'desc',
  winPct: 'desc',
  avgCoins: 'desc',
  maxMoveMs: 'asc',
};

/** Defensive parse: missing key, null, or garbage all become null (never "Invalid Date"). */
function parseSubmitted(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Hide a pending entry once the exact same submission appears on the published board. */
function filterUnscoredPending(board: Leaderboard | null, pending: PendingBot[]): PendingBot[] {
  if (!board || pending.length === 0) return pending;
  const scored = new Set<string>();
  for (const bot of board.bots) {
    const date = parseSubmitted(bot.submitted);
    if (date) scored.add(`${bot.name}\0${Math.floor(date.getTime() / 1000)}`);
  }
  return pending.filter((bot) => {
    const date = parseSubmitted(bot.submitted);
    return !date || !scored.has(`${bot.botName}\0${Math.floor(date.getTime() / 1000)}`);
  });
}

function sortValue(bot: LeaderboardBot, key: SortKey): number | null {
  if (key === 'submitted') return parseSubmitted(bot.submitted)?.getTime() ?? null;
  return bot[key] ?? null;
}

const ELO_TOOLTIP =
  'Winner-take-all Bradley-Terry rating on the Elo scale (anchored at 1500). ' +
  'Only winning counts — 2nd place rates the same as 4th — and beating a ' +
  'strong field pays more than farming a weak one. Wide spreads are normal.';

function SortableHeader({
  label,
  sortKey,
  activeKey,
  dir,
  onSort,
  align = 'right',
  title,
  className,
}: {
  label: string;
  sortKey: SortKey;
  activeKey: SortKey;
  dir: SortDir;
  onSort: (key: SortKey) => void;
  align?: 'left' | 'right';
  title?: string;
  className?: string;
}) {
  const active = sortKey === activeKey;
  return (
    <th
      className={`cursor-pointer py-2 pr-2 select-none ${align === 'right' ? 'text-right' : ''} ${active ? 'text-white' : 'text-gray-400 hover:text-white'} ${className ?? ''}`}
      onClick={() => onSort(sortKey)}
      aria-sort={active ? (dir === 'desc' ? 'descending' : 'ascending') : 'none'}
      title={title}
    >
      {label}
      {active ? (dir === 'desc' ? ' ▼' : ' ▲') : ''}
    </th>
  );
}

function LeaderboardTable({ board, pending }: { board: Leaderboard; pending: PendingBot[] }) {
  const medals = ['🥇', '🥈', '🥉'];
  // Old cached boards during rollout may predate the rating system —
  // hide the Elo column and fall back to win % ordering.
  const hasElo = board.bots.some((bot) => typeof bot.elo === 'number');
  const [sortKey, setSortKey] = useState<SortKey>(hasElo ? 'elo' : 'winPct');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const handleSort = useCallback(
    (key: SortKey) => {
      if (key === sortKey) {
        setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
      } else {
        setSortKey(key);
        setSortDir(DEFAULT_SORT_DIR[key]);
      }
    },
    [sortKey],
  );

  // Rank (and medals) always reflect standing by Elo (win % on boards
  // without ratings), independent of the column the table is sorted by.
  const rankByName = new Map(
    [...board.bots].sort((a, b) => compareStanding(a, b, hasElo)).map((bot, i) => [bot.name, i]),
  );

  const bots = [...board.bots].sort((a, b) => {
    if (sortKey === 'elo') {
      const standing = compareStanding(a, b, hasElo);
      return sortDir === 'desc' ? standing : -standing;
    }
    const av = sortValue(a, sortKey);
    const bv = sortValue(b, sortKey);
    // Unrated (null elo) or undated bots sort last regardless of direction.
    if (av == null || bv == null) return (av == null ? 1 : 0) - (bv == null ? 1 : 0);
    const diff = av - bv;
    return sortDir === 'desc' ? -diff : diff;
  });

  return (
    <div className="mx-auto overflow-x-auto px-4">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b-2 border-black text-left">
            <th className="py-2 pr-2">Rank</th>
            <th className="py-2 pr-2">Bot</th>
            <SortableHeader
              label="Uploaded"
              sortKey="submitted"
              activeKey={sortKey}
              dir={sortDir}
              onSort={handleSort}
              align="left"
              title="When the bot entered the tournament (house bots predate it)"
            />
            {hasElo && (
              <SortableHeader
                label="Elo"
                sortKey="elo"
                activeKey={sortKey}
                dir={sortDir}
                onSort={handleSort}
                title={ELO_TOOLTIP}
              />
            )}
            <SortableHeader
              label="Wins"
              sortKey="wins"
              activeKey={sortKey}
              dir={sortDir}
              onSort={handleSort}
              className="hidden md:table-cell"
            />
            <SortableHeader
              label="Games"
              sortKey="games"
              activeKey={sortKey}
              dir={sortDir}
              onSort={handleSort}
              className="hidden md:table-cell"
            />
            <SortableHeader label="Win %" sortKey="winPct" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
            <SortableHeader
              label="Coins"
              sortKey="avgCoins"
              activeKey={sortKey}
              dir={sortDir}
              onSort={handleSort}
              title="Average coins per game"
              className="hidden lg:table-cell"
            />
            <SortableHeader
              label="Max ms"
              sortKey="maxMoveMs"
              activeKey={sortKey}
              dir={sortDir}
              onSort={handleSort}
              title="Slowest move, in milliseconds"
              className="hidden lg:table-cell"
            />
          </tr>
        </thead>
        <tbody>
          {bots.map((bot) => {
            const rank = rankByName.get(bot.name) ?? 0;
            const submittedDate = parseSubmitted(bot.submitted);
            return (
              <tr key={bot.name} className="border-b border-gray-200">
                <td className="py-2 pr-2">{medals[rank] ?? rank + 1}</td>
                <td className="py-2 pr-2">
                  <div>
                    <span className="font-mono">{bot.name}</span>
                  </div>
                  {(bot.author || !bot.builtin) && (
                    <div className="flex items-center gap-1.5 text-sm text-gray-500">
                      {bot.author && <span>by {bot.author}</span>}
                      {!bot.builtin && (
                        <span className="bg-neutral-200 px-1.5 py-0.5 text-xs whitespace-nowrap text-black">
                          uploaded
                        </span>
                      )}
                    </div>
                  )}
                  {(bot.model || bot.note) && (
                    <div className="text-xs text-gray-400">
                      {bot.model ?? bot.note}
                      {bot.year ? ` · ${bot.year}` : ''}
                    </div>
                  )}
                </td>
                <td
                  className="py-2 pr-2 whitespace-nowrap text-gray-600"
                  title={bot.submitted ?? undefined}
                  suppressHydrationWarning
                >
                  {submittedDate
                    ? submittedDate.toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })
                    : '—'}
                </td>
                {hasElo && (
                  <td className="py-2 pr-2 text-right">{typeof bot.elo === 'number' ? bot.elo.toFixed(1) : '—'}</td>
                )}
                <td className="hidden py-2 pr-2 text-right md:table-cell" title={`${bot.wins}`}>
                  {Math.round(bot.wins)}
                </td>
                <td className="hidden py-2 pr-2 text-right md:table-cell">{bot.games}</td>
                <td className="py-2 pr-2 text-right">{bot.winPct}%</td>
                <td className="hidden py-2 pr-2 text-right lg:table-cell">{bot.avgCoins}</td>
                <td className="hidden py-2 text-right lg:table-cell">{bot.maxMoveMs}</td>
              </tr>
            );
          })}
        </tbody>
        {pending.length > 0 && (
          <tbody className="border-t-2 border-gray-300 text-gray-500">
            {pending.map((bot) => {
              const submittedDate = parseSubmitted(bot.submitted);
              return (
                <tr key={bot.id} className="border-b border-gray-200">
                  <td className="py-2 pr-2">—</td>
                  <td className="py-2 pr-2">
                    <div>
                      <span className="font-mono text-gray-700">{bot.botName}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-sm text-gray-500">
                      <span>by {bot.author}</span>
                      <span className="bg-neutral-200 px-1.5 py-0.5 text-xs whitespace-nowrap text-black">
                        pending calculation
                      </span>
                    </div>
                  </td>
                  <td
                    className="py-2 pr-2 whitespace-nowrap text-gray-600"
                    title={bot.submitted}
                    suppressHydrationWarning
                  >
                    {submittedDate
                      ? submittedDate.toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })
                      : '—'}
                  </td>
                  {hasElo && <td className="py-2 pr-2 text-right">—</td>}
                  <td className="hidden py-2 pr-2 text-right md:table-cell">—</td>
                  <td className="hidden py-2 pr-2 text-right md:table-cell">—</td>
                  <td className="py-2 pr-2 text-right">—</td>
                  <td className="hidden py-2 pr-2 text-right lg:table-cell">—</td>
                  <td className="hidden py-2 text-right lg:table-cell">—</td>
                </tr>
              );
            })}
          </tbody>
        )}
      </table>
      <p className="mt-2 text-xs text-gray-500">
        {board.totalGames} games per tournament · random 4-player seatings · ties split wins ·{' '}
        {hasElo && (
          <>
            <span title={ELO_TOOLTIP} className="cursor-help underline decoration-dotted">
              Elo
            </span>{' '}
            counts only wins, adjusted for opponent strength ·{' '}
          </>
        )}
        updated <span suppressHydrationWarning>{new Date(board.updated).toLocaleString()}</span>
      </p>
    </div>
  );
}

/** Reigning champion: best Elo, ties broken by win % (win % alone on
 *  pre-rating boards), among bots that have actually played. Null on an
 *  empty or gamesless board. */
function championOf(board: Leaderboard): LeaderboardBot | null {
  const hasElo = board.bots.some((bot) => typeof bot.elo === 'number');
  const played = board.bots.filter((bot) => bot.games > 0);
  if (played.length === 0) return null;
  return [...played].sort((a, b) => compareStanding(a, b, hasElo))[0];
}

function ChampionShowcase({ board }: { board: Leaderboard }) {
  const champion = championOf(board);
  if (!champion) return null;
  const hasElo = typeof champion.elo === 'number';
  return (
    <section className="subarticle prose">
      <h3 className="subarticle-title">Champion</h3>
      <div className="overflow-hidden bg-white break-words">
        <div className="flex flex-col items-center gap-4 border-4 border-black bg-white p-4 sm:flex-row sm:gap-6">
          <div className="h-56 w-44 shrink-0">
            <TrophyModel alt={`Trophy awarded to ${champion.name}`} />
          </div>
          <div className="text-center sm:text-left">
            <div className="mt-1 font-mono text-2xl font-bold break-all">{champion.name}</div>
            {champion.author && <div className="text-sm text-gray-600">by {champion.author}</div>}
            <div className="mt-2 text-sm">
              {hasElo && `Elo ${(champion.elo as number).toFixed(1)} · `}
              {champion.winPct}% win rate
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function UploadForm({ onSubmitted }: { onSubmitted: (botName: string) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/camelUpCup/submit', {
        method: 'POST',
        body: new FormData(e.currentTarget),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Submission failed.');
        return;
      }
      formRef.current?.reset();
      onSubmitted(data.botName);
    } catch {
      setError('Submission failed — check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="mx-auto mt-4 space-y-3 px-4 lg:w-11/12">
      <div className="flex flex-col gap-3 sm:flex-row">
        <TextField
          label="Bot name"
          className="flex-1"
          name="botName"
          required
          pattern="[A-Za-z][A-Za-z0-9_-]{2,23}"
          title="3–24 characters: letters, digits, underscores, or dashes; starts with a letter"
          placeholder="MyCamelBot"
        />
        <TextField label="Your name" className="flex-1" name="author" required maxLength={40} placeholder="Fred" />
      </div>
      <TextField label="Bot file (.py, max 64 KB)" name="file" type="file" accept=".py" required />
      {error && <Notice>{error}</Notice>}
      <div className="flex justify-center">
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? 'Submitting…' : 'Enter the tournament'}
        </Button>
      </div>
    </form>
  );
}

const CamelUpCupLeaderboard = () => {
  const { board, pending } = useLoaderData<typeof loader>();
  const revalidator = useRevalidator();
  // The bot just entered from this page, if any.
  const [entered, setEntered] = useState<string | null>(null);
  const visiblePending = filterUnscoredPending(board, pending);
  // Null on boards published before these were recorded.
  const ratings = board && ratingRanges(board);
  const headToHead = board && headToHeadTable(board);

  const handleSubmitted = useCallback(
    (botName: string) => {
      setEntered(botName);
      void revalidator.revalidate();
    },
    [revalidator],
  );

  return (
    <div className="relative z-10 flex min-h-screen flex-col bg-black bg-fixed">
      <Navbar />
      <main className="flex-grow">
        <section className="article">
          <article className="article-card">
            <header className="article-header">
              <h1 className="article-title">Camel Up Cup</h1>
            </header>
            <div className="prose">
              <section className="subarticle prose">
                <div className="overflow-hidden bg-white break-words">
                  <p>
                    The <Link to="/camel-up-cup/2018">original 2018 bring-your-own-bot tournament</Link> never really
                    ended.
                    <br />
                    Write a Python bot that plays Camel Up, upload it below, and it'll play in the next tournament
                    against every bot on this board.
                  </p>
                </div>
              </section>

              {board && <ChampionShowcase board={board} />}

              <section className="subarticle prose">
                <h3 className="subarticle-title">Standings</h3>
                <div className="overflow-hidden bg-white break-words">
                  {board ? (
                    <LeaderboardTable board={board} pending={visiblePending} />
                  ) : visiblePending.length > 0 ? (
                    <div className="px-4">
                      <p>No tournament results yet.</p>
                      <ul className="mt-2 list-none space-y-1 pl-0 text-sm text-gray-600">
                        {visiblePending.map((bot) => (
                          <li key={bot.id} className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-black">{bot.botName}</span>
                            <span>by {bot.author}</span>
                            <span className="bg-neutral-200 px-1.5 py-0.5 text-xs whitespace-nowrap text-black">
                              pending calculation
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p>No tournament results yet — be the first to submit a bot.</p>
                  )}
                </div>
              </section>

              {ratings && (
                <section className="subarticle prose">
                  <h3 className="subarticle-title">Rating ranges</h3>
                  <RatingChart ratings={ratings} />
                </section>
              )}

              {headToHead && (
                <section className="subarticle prose">
                  <h3 className="subarticle-title">Head to head</h3>
                  <HeadToHeadTable table={headToHead} />
                </section>
              )}

              <section className="subarticle prose">
                <h3 className="subarticle-title">Enter your bot</h3>
                <div className="overflow-hidden bg-white break-words">
                  <p>
                    One .py file, one class with a <code className="font-mono">move(player, gamestate)</code> method
                    returning <code className="font-mono">[0]</code> (roll),{' '}
                    <code className="font-mono">[1, trap_type, pos]</code>,{' '}
                    <code className="font-mono">[2, camel]</code> (round bet),{' '}
                    <code className="font-mono">[3, camel]</code> (game winner) or{' '}
                    <code className="font-mono">[4, camel]</code> (game loser). Standard-library compute only (math,
                    random, itertools, …) — no network, files, or threads. Max 5 seconds per move: slower bots are
                    disqualified, crashing moves become dice rolls. Grab the engine and full rules from{' '}
                    <a href="https://github.com/trbarron/Camel_Up_Cup_2K18">the GitHub repo</a> to test locally first.
                  </p>
                  {entered && (
                    <Notice tone="info" title={`${entered} is entered.`} className="mx-4 mt-4 lg:mx-auto lg:w-11/12">
                      Tyler runs the tournaments by hand and has been emailed. Your bot will be on the board after the
                      next run, so check back in a few days.
                    </Notice>
                  )}
                  <UploadForm onSubmitted={handleSubmitted} />
                </div>
              </section>
            </div>
          </article>
        </section>

        <section className="mx-auto mb-8 max-w-4xl bg-white px-6 py-8 lg:px-12">
          <h2 className="font-neo mb-6 border-b-4 border-black pb-2 text-2xl font-extrabold tracking-tight text-black uppercase">
            Comments
          </h2>
          <Giscus term="camel-up-cup" />
        </section>
      </main>
      <Footer />
    </div>
  );
};

export default CamelUpCupLeaderboard;
