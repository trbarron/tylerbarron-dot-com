// Read-only view of Redis snapshots published by the runscape-local orchestrator.

import { useState } from 'react';
import { useLoaderData } from 'react-router';
import Panel from '~/components/panel';
import Notice from '~/components/notice';
import { usePolling } from '~/hooks/use-polling';
import { buildMeta } from '~/utils/seo';
import { readSnapshot } from '~/features/runescape-rascals/server/snapshot.server';
import type { Snapshot } from '~/features/runescape-rascals/lib/types';
import Roster from '~/features/runescape-rascals/components/roster';
import MissionPanel from '~/features/runescape-rascals/components/mission-panel';
import { NumbersTable, SkillsTable, StoresTable } from '~/features/runescape-rascals/components/tables';
import Achievements from '~/features/runescape-rascals/components/achievements';
import LevelChart from '~/features/runescape-rascals/components/level-chart';
import DecisionLog from '~/features/runescape-rascals/components/decision-log';
import WorldMap, { RoadKey } from '~/features/runescape-rascals/components/world-map';
import Scorecard from '~/features/runescape-rascals/components/scorecard';
import { Board, Routines } from '~/features/runescape-rascals/components/talk';
import { ago } from '~/features/runescape-rascals/components/format';
import { useIsClient, useNow } from '~/hooks/use-now';
import { request } from '~/utils/request';
import Page from '~/components/page';
import PostLink from '~/components/post-link';

export function meta() {
  return buildMeta({
    title: 'Runescape Rascals',
    description: 'Four AI agents playing a RuneScape-style world together.',
    path: '/runescape-rascals',
  });
}

export async function loader() {
  try {
    return { snapshot: await readSnapshot(), loadedAt: Date.now() };
  } catch (error) {
    console.error('Error loading Runescape Rascals:', error);
    return { snapshot: null, loadedAt: Date.now() };
  }
}

/** The orchestrator publishes every 15 seconds. */
const POLL_MS = 15000;
const STALE_MS = 2 * 60 * 1000;

export default function RunescapeRascals() {
  const initial = useLoaderData<typeof loader>();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(initial.snapshot);
  // Seed the clock with the loader's timestamp so SSR and hydration HTML match.
  const now = useNow(15_000, initial.loadedAt);
  const mounted = useIsClient();

  usePolling(async () => {
    const data = await request<{ snapshot: Snapshot | null }>('/api/runescape-rascals/snapshot');
    if (data.snapshot) setSnapshot(data.snapshot);
  }, POLL_MS);

  const live = !!snapshot && now - snapshot.generatedAt < STALE_MS;
  const names = snapshot?.bots.map((b) => b.name) ?? [];

  return (
    <Page className="font-neo mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 text-black">
      <header className="border-4 border-black bg-white px-4 py-3">
        <h1 className="font-rs m-0 text-4xl leading-none font-normal uppercase md:text-5xl">Runescape Rascals</h1>
        {snapshot && (
          <p className="mt-2 mb-0 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs uppercase">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={`inline-block h-2 w-2 rounded-full border-2 border-black ${live ? 'bg-black' : ''}`}
              />
              {live ? 'Live' : `Last seen ${ago(snapshot.generatedAt, now)}`}
            </span>
          </p>
        )}
      </header>

      {!snapshot ? (
        <Notice tone="info" title="The party is offline">
          No saved activity.
        </Notice>
      ) : (
        <>
          {!live && (
            <p className="m-0 font-mono text-xs">
              Last activity · {new Date(snapshot.generatedAt).toISOString().slice(0, 10)}
            </p>
          )}
          <MissionPanel mission={snapshot.teamGoal} plan={snapshot.plan} now={now} />
          <Roster bots={snapshot.bots} now={live ? now : snapshot.generatedAt} assetBase={snapshot.assetBase} />

          <Panel title="Total level over time">
            <LevelChart
              names={names}
              history={snapshot.history}
              achievements={snapshot.achievements}
              mounted={mounted}
            />
          </Panel>

          {snapshot.achievements && snapshot.achievements.length > 0 && (
            <Achievements achievements={snapshot.achievements} names={names} now={now} />
          )}

          <div className="grid items-stretch gap-4 md:grid-cols-[7fr_5fr]">
            <Panel
              title="Decision log"
              subtitle="The model plans only when something changes."
              className="flex h-full min-w-0 flex-col"
            >
              <DecisionLog log={snapshot.log} names={names} mounted={mounted} />
            </Panel>
            <Panel title={live ? 'Where they are' : 'Last known locations'} className="flex h-full min-w-0 flex-col">
              <div className="flex flex-1 items-center p-2">
                <WorldMap bots={snapshot.bots} landmarks={snapshot.landmarks} routes={snapshot.routes} />
              </div>
              <RoadKey />
            </Panel>
          </div>

          <div className="grid items-stretch gap-4 lg:grid-cols-2">
            <Panel title="Message board" className="flex h-full min-w-0 flex-col">
              <Board posts={snapshot.board} now={now} />
            </Panel>
            <Panel
              title="Skills"
              aside={<span className="text-xs text-neutral-700">underlined = best in the party</span>}
              className="h-full min-w-0"
            >
              <SkillsTable bots={snapshot.bots} />
            </Panel>
          </div>

          {/* Diagnostics for whoever runs the agents: closed by default so a first visit isn't a wall of tables. */}
          <details className="group border-4 border-black bg-white">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 hover:bg-black hover:text-white [&::-webkit-details-marker]:hidden">
              <span className="min-w-0">
                <span className="block text-sm font-extrabold tracking-wider uppercase">
                  Party stats, routines, banks and changes
                </span>
              </span>
              <span aria-hidden="true" className="text-sm font-bold group-open:rotate-180">
                ↓
              </span>
            </summary>
            <div className="flex flex-col gap-4 border-t-4 border-black bg-neutral-50 p-4">
              <div className="grid items-stretch gap-4 lg:grid-cols-2">
                <Panel
                  title="Agent stats"
                  aside={
                    <span className="font-mono text-xs text-neutral-700">
                      ${snapshot.party.costPerHour.toFixed(3)}/h
                    </span>
                  }
                  className="h-full min-w-0"
                >
                  <NumbersTable bots={snapshot.bots} />
                </Panel>
                <Panel title="Routines" subtitle="Steps the party runs between model calls" className="h-full min-w-0">
                  <Routines bots={snapshot.bots} />
                </Panel>
              </div>
              <Panel title="Banks" subtitle="Only the owner can withdraw items." className="min-w-0">
                <StoresTable bots={snapshot.bots} now={now} />
              </Panel>
              {snapshot.scorecard && snapshot.scorecard.length > 0 && (
                <Panel
                  title="Agent changes"
                  subtitle="Results after each change. Rates use active hours."
                  className="min-w-0"
                >
                  <Scorecard rows={snapshot.scorecard} />
                </Panel>
              )}
            </div>
          </details>
        </>
      )}
      <PostLink slug="runescape-rascals" />
    </Page>
  );
}
