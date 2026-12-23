import { useId, useMemo } from 'react';
import Button from '~/components/Button';
import { Checkbox } from '~/components/Field';
import Panel from '~/components/Panel';
import { ratingBand } from '../lib/frequencies';
import { buildIndex, openingBranches } from '../lib/scheduler';
import {
  CLOCK_SECONDS,
  ELO_MAX,
  ELO_MIN,
  MAX_MULTIPLIER,
  STRIKES,
  type DrillConfig,
  type InputMode,
  type Repertoire,
} from '../lib/types';
import type { RepertoireStore } from '../lib/storage';
import type { StudyPlan } from '../lib/study';
import type { RecognitionCard } from '../lib/recognition';
import RecognitionSettings from './RecognitionSettings';
import StudySettings from './StudySettings';
import Segmented from './Segmented';

interface DrillSettingsProps {
  rep: Repertoire;
  store: RepertoireStore;
  onStudy: (plan: StudyPlan) => void;
  onRecognition: (cards: RecognitionCard[]) => void;
  config: DrillConfig;
  onChange: (config: DrillConfig) => void;
  onStart: () => void;
  onProgress: () => void;
}

const INPUTS: { value: InputMode; label: string }[] = [
  { value: 'board', label: 'Board' },
  { value: 'type', label: 'Type notation' },
];

const SUMMARY = 'font-neo cursor-pointer text-xs font-bold tracking-wide uppercase hover:opacity-70';
const LABEL = 'font-neo mb-1 block text-xs font-bold tracking-wide uppercase';

export default function DrillSettings({
  rep,
  config,
  onChange,
  onStart,
  onProgress,
  store,
  onStudy,
  onRecognition,
}: DrillSettingsProps) {
  const branches = useMemo(() => openingBranches(rep), [rep]);
  // Saved choices from an earlier import of a different PGN may not exist any more.
  const chosen = useMemo(
    () => config.branches?.filter((id) => branches.some((b) => b.id === id)) ?? null,
    [config.branches, branches],
  );
  const index = useMemo(() => buildIndex(rep, chosen), [rep, chosen]);
  const decisions = index.decisions.length;
  const eloId = useId();
  const lichess = config.replyMode === 'lichess';
  const set = (patch: Partial<DrillConfig>) => onChange({ ...config, ...patch });

  const toggleBranch = (id: string, on: boolean) => {
    const current = chosen ?? branches.map((b) => b.id);
    const next = on ? [...current, id] : current.filter((b) => b !== id);
    set({ branches: next.length === branches.length ? null : next });
  };

  const noneChosen = chosen !== null && chosen.length === 0;

  return (
    <Panel padded title="Drill" subtitle={rep.name}>
      <div className="space-y-5">
        <div className="space-y-2">
          <span className={LABEL}>Mode</span>
          <Segmented
            label="Mode"
            options={[
              { value: 'timed', label: 'Timed' },
              { value: 'study', label: 'Study' },
              { value: 'recognition', label: 'Recognition' },
            ]}
            value={config.mode}
            onChange={(mode) => set({ mode })}
          />
        </div>
        <div className="space-y-2">
          <span className={LABEL}>Input</span>
          <Segmented
            label="Input"
            options={INPUTS}
            value={config.inputMode}
            onChange={(inputMode) => set({ inputMode })}
          />
        </div>

        <p className="font-neo text-sm">
          {config.mode === 'recognition' ? (
            'Find the move, then say what decides it'
          ) : config.mode === 'study' ? (
            'Untimed · Book moves only'
          ) : (
            <>
              {CLOCK_SECONDS} s per move · {STRIKES} strikes · ×{MAX_MULTIPLIER} max multiplier
            </>
          )}
        </p>

        {config.mode !== 'recognition' && branches.length > 1 && (
          <details className="border-2 border-black p-3">
            <summary className={SUMMARY}>
              Openings · {chosen ? `${chosen.length} of ${branches.length}` : 'all'}
            </summary>
            <div className="mt-3 flex gap-2">
              <Button size="sm" onClick={() => set({ branches: null })}>
                All
              </Button>
              <Button size="sm" onClick={() => set({ branches: [] })}>
                None
              </Button>
            </div>
            <ul className="mt-3 space-y-2">
              {branches.map((b) => (
                <li key={b.id}>
                  <Checkbox
                    label={
                      <span>
                        <span className="font-mono">{b.label}</span>{' '}
                        <span className="text-gray-600">({b.lineCount} lines)</span>
                      </span>
                    }
                    checked={!chosen || chosen.includes(b.id)}
                    onChange={(e) => toggleBranch(b.id, e.target.checked)}
                  />
                </li>
              ))}
            </ul>
          </details>
        )}

        {config.mode === 'recognition' ? (
          <RecognitionSettings rep={rep} onStart={onRecognition} />
        ) : config.mode === 'study' ? (
          <StudySettings index={index} disabled={noneChosen} store={store} onStart={onStudy} />
        ) : (
          <>
            <details className="border-2 border-black p-3">
              <summary className={SUMMARY}>Opponent · {lichess ? 'Lichess blitz' : 'Adaptive'}</summary>
              <div className="mt-3 space-y-3">
                <Segmented
                  label="Opponent replies"
                  options={[
                    { value: 'lichess', label: 'Lichess blitz' },
                    { value: 'adaptive', label: 'Adaptive' },
                  ]}
                  value={config.replyMode}
                  onChange={(replyMode) => set({ replyMode })}
                />
                {lichess ? (
                  <p className="font-neo text-sm">
                    Replies follow blitz frequencies among your book moves. Maia fills gaps in the data.
                  </p>
                ) : (
                  <>
                    <p className="font-neo text-sm">Prioritize unseen lines, misses and slow answers.</p>
                    <Checkbox
                      label="Weight replies by Elo"
                      checked={config.maiaWeighting}
                      onChange={(e) => set({ maiaWeighting: e.target.checked })}
                    />
                  </>
                )}
                <Checkbox
                  label="Include out-of-book deviations"
                  checked={config.deviations}
                  onChange={(e) => set({ deviations: e.target.checked })}
                />
                <div>
                  <label htmlFor={eloId} className={LABEL}>
                    Opponent Elo · <span className="font-mono">{config.elo}</span>
                  </label>
                  <input
                    id={eloId}
                    type="range"
                    className="w-full"
                    min={ELO_MIN}
                    max={ELO_MAX}
                    step={100}
                    value={config.elo}
                    disabled={!lichess && !config.maiaWeighting && !config.deviations}
                    onChange={(e) => set({ elo: Number(e.target.value) })}
                  />
                </div>
                {lichess && (
                  <p className="font-neo text-xs text-gray-600">
                    {ratingBand(config.elo).label} · Blitz counts adapted from{' '}
                    <a className="underline" href="https://mychesslab.uk/open-data">
                      MyChessLab
                    </a>{' '}
                    (
                    <a className="underline" href="https://creativecommons.org/licenses/by/4.0/">
                      CC BY 4.0
                    </a>
                    )
                  </p>
                )}
                {(lichess || config.maiaWeighting || config.deviations) && (
                  <p className="font-neo text-xs text-gray-600">Maia downloads once if needed (~44 MB).</p>
                )}
              </div>
            </details>

            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={noneChosen || !decisions}
              onClick={onStart}
            >
              Start drill
            </Button>
            {!noneChosen && !decisions && (
              <p className="font-neo text-sm text-gray-700">No {rep.side} moves to drill in this repertoire.</p>
            )}
          </>
        )}
        <Button className="w-full" onClick={onProgress}>
          Progress
        </Button>
      </div>
    </Panel>
  );
}
