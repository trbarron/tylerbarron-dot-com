import { useState } from 'react';
import Notice from '~/components/Notice';
import Panel from '~/components/Panel';
import { useLeaderboard } from '~/hooks/useLeaderboard';
import { useRepertoires } from '~/hooks/useRepertoires';
import { postRun } from '~/utils/openingBlitz/leaderboard';
import { buildRepertoire, parsePgn } from '~/utils/openingBlitz/pgnTree';
import type { Starter } from '~/utils/openingBlitz/starters';
import { recordRun } from '~/utils/openingBlitz/storage';
import type { PositionKey, RunResult } from '~/utils/openingBlitz/types';
import DrillArena from './DrillArena';
import DrillSettings from './DrillSettings';
import ImportPanel from './ImportPanel';
import ProgressView from './ProgressView';
import Leaderboard from './Leaderboard';
import RepertoireList from './RepertoireList';
import RunSummary from './RunSummary';

type View =
  | { kind: 'setup' }
  | { kind: 'drill'; run: number; review?: PositionKey[] }
  | { kind: 'summary'; run: number; result: RunResult; review: boolean; personalBest: boolean }
  | { kind: 'progress'; run: number };

const runNumber = (v: View) => (v.kind === 'setup' ? 0 : v.run);

/** The page: setup, a run, and its summary. */
export default function OpeningBlitzApp() {
  const { store, repertoires, active, config, history, persistent, save, remove, rename, select, setConfig } =
    useRepertoires();
  const [view, setView] = useState<View>({ kind: 'setup' });
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const { player, standings, failed, refresh } = useLeaderboard();
  // The last run posted without a username, so choosing one can credit it.
  const [unclaimed, setUnclaimed] = useState<string | undefined>();

  const current = active ?? repertoires?.at(-1) ?? null;
  const replacing = repertoires?.find((r) => r.id === replacingId) ?? null;

  const finishRun = (run: number, result: RunResult, review?: PositionKey[]) => {
    setView({
      kind: 'summary',
      run,
      result,
      review: !!review,
      personalBest: !review && !!current && recordRun(current.id, result.score),
    });
    if (review || !result.attempts) return;
    postRun(player, result)
      .then((posted) => {
        setUnclaimed(posted.unclaimed);
        refresh();
      })
      .catch(() => {});
  };

  const leaderboard = (
    <Leaderboard
      player={player}
      standings={standings}
      failed={failed}
      unclaimed={unclaimed}
      onClaimed={() => {
        setUnclaimed(undefined);
        refresh();
      }}
    />
  );

  const showProgress = () => setView((v) => ({ kind: 'progress', run: runNumber(v) }));

  const startRun = (review?: PositionKey[]) => setView((v) => ({ kind: 'drill', run: runNumber(v) + 1, review }));

  const loadStarter = async (starter: Starter) => {
    if (repertoires?.some((r) => r.id === starter.id)) {
      select(starter.id);
      return;
    }
    const rep = buildRepertoire(parsePgn(starter.pgn), {
      name: starter.name,
      side: starter.side,
      source: 'starter',
      id: starter.id,
    });
    await save(rep);
  };

  return (
    <>
      <header className="border-4 border-black bg-black px-6 py-5 text-white">
        {/* Back to setup from a run or a summary. */}
        <button
          type="button"
          className="block border-0 bg-transparent p-0 text-left text-white hover:bg-transparent hover:text-white hover:opacity-80"
          onClick={() => setView({ kind: 'setup' })}
        >
          <h1 className="font-neo text-3xl leading-none font-extrabold tracking-tight uppercase md:text-4xl">
            Opening Blitz
          </h1>
        </button>
        <p className="font-neo mt-2 text-sm text-white/80">
          Drill your Chessbook opening repertoire against the clock.
        </p>
      </header>
      {content()}
    </>
  );

  function content() {
    if (repertoires === null || !store) {
      return (
        <Panel padded>
          <p className="font-neo text-sm text-gray-600">Loading…</p>
        </Panel>
      );
    }

    if (view.kind === 'drill' && current) {
      const review = view.review;
      return (
        <DrillArena
          key={view.run}
          rep={current}
          config={config}
          store={store}
          review={review}
          onFinish={(result) => finishRun(view.run, result, review)}
        />
      );
    }

    if (view.kind === 'progress' && current) {
      return (
        <ProgressView
          rep={current}
          store={store}
          onPractice={(keys) => startRun(keys)}
          onBack={() => setView({ kind: 'setup' })}
        />
      );
    }

    if (view.kind === 'summary') {
      return (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <RunSummary
            result={view.result}
            review={view.review}
            personalBest={view.personalBest}
            onPracticeMisses={() =>
              startRun([...new Set(view.result.misses.filter((m) => m.inBook).map((m) => m.key))])
            }
            onDrillAgain={() => startRun()}
            onChangeSettings={() => setView({ kind: 'setup' })}
            onProgress={showProgress}
          />
          {leaderboard}
        </div>
      );
    }

    const importPanel = (
      <ImportPanel
        key={repertoires.length ? 'some' : 'none'}
        initialTab={repertoires.length ? 'pgn' : 'starters'}
        replacing={replacing}
        onCancelReplace={() => setReplacingId(null)}
        onImported={async (rep) => {
          await save(rep);
          setReplacingId(null);
        }}
        onStarter={loadStarter}
      />
    );

    return (
      <div className="space-y-4">
        {!persistent && (
          <Notice tone="info">This browser can’t store repertoires. They last until the tab closes.</Notice>
        )}
        {current ? (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <div className="space-y-4">
              <DrillSettings
                rep={current}
                config={config}
                onChange={setConfig}
                onStart={() => startRun()}
                onProgress={showProgress}
              />
              {leaderboard}
            </div>
            <div className="space-y-4">
              <RepertoireList
                repertoires={repertoires}
                activeId={current.id}
                best={history.best}
                onSelect={select}
                onRename={rename}
                onReplace={setReplacingId}
                onDelete={remove}
              />
              {importPanel}
            </div>
          </div>
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
            {importPanel}
            {leaderboard}
          </div>
        )}
      </div>
    );
  }
}
