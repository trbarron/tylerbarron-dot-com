import { useId, useMemo } from 'react';
import Button from '~/components/Button';
import { Checkbox } from '~/components/Field';
import Panel from '~/components/Panel';
import { buildIndex, openingBranches } from '~/utils/openingBlitz/scheduler';
import {
  CLOCK_CHOICES,
  ELO_MAX,
  ELO_MIN,
  STRIKES,
  type ClockSeconds,
  type DrillConfig,
  type InputMode,
  type Repertoire,
  type StartMode,
} from '~/utils/openingBlitz/types';
import Segmented from './Segmented';

interface DrillSettingsProps {
  rep: Repertoire;
  config: DrillConfig;
  onChange: (config: DrillConfig) => void;
  onStart: () => void;
}

const INPUTS: { value: InputMode; label: string }[] = [
  { value: 'board', label: 'Board' },
  { value: 'type', label: 'Type notation' },
];

const MODES: { value: StartMode; label: string }[] = [
  { value: 'sprint', label: 'Branch Sprint' },
  { value: 'full', label: 'Full Line' },
];

const SUMMARY = 'font-neo cursor-pointer text-xs font-bold tracking-wide uppercase hover:opacity-70';
const LABEL = 'font-neo mb-1 block text-xs font-bold tracking-wide uppercase';

export default function DrillSettings({ rep, config, onChange, onStart }: DrillSettingsProps) {
  const branches = useMemo(() => openingBranches(rep), [rep]);
  // Saved choices from an earlier import of a different PGN may not exist any more.
  const chosen = useMemo(
    () => config.branches?.filter((id) => branches.some((b) => b.id === id)) ?? null,
    [config.branches, branches],
  );
  const decisions = useMemo(() => buildIndex(rep, chosen).decisions.length, [rep, chosen]);
  const eloId = useId();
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
          <span className={LABEL}>Input</span>
          <Segmented
            label="Input"
            options={INPUTS}
            value={config.inputMode}
            onChange={(inputMode) => set({ inputMode })}
          />
          <Checkbox
            label="Hide board coordinates"
            checked={config.hideCoordinates}
            onChange={(e) => set({ hideCoordinates: e.target.checked })}
          />
        </div>

        <div>
          <span className={LABEL}>Shot clock per move · {STRIKES} strikes</span>
          <Segmented
            label="Shot clock per move"
            options={CLOCK_CHOICES.map((s) => ({ value: s, label: `${s} s` }))}
            value={config.clock[config.inputMode]}
            onChange={(seconds: ClockSeconds) => set({ clock: { ...config.clock, [config.inputMode]: seconds } })}
          />
        </div>

        <div>
          <span className={LABEL}>Start</span>
          <Segmented label="Start" options={MODES} value={config.mode} onChange={(mode) => set({ mode })} />
        </div>

        {branches.length > 1 && (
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

        <details className="border-2 border-black p-3">
          <summary className={SUMMARY}>Maia opponent</summary>
          <div className="mt-3 space-y-3">
            <Checkbox
              label="Weight replies by Elo"
              checked={config.maiaWeighting}
              onChange={(e) => set({ maiaWeighting: e.target.checked })}
            />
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
                disabled={!config.maiaWeighting && !config.deviations}
                onChange={(e) => set({ elo: Number(e.target.value) })}
              />
            </div>
            <p className="font-neo text-xs text-gray-600">Downloads Maia (~44 MB) the first time.</p>
          </div>
        </details>

        <Button variant="primary" size="lg" className="w-full" disabled={noneChosen || !decisions} onClick={onStart}>
          Start drill
        </Button>
        {!noneChosen && !decisions && (
          <p className="font-neo text-sm text-gray-700">No {rep.side} moves to drill in this repertoire.</p>
        )}
      </div>
    </Panel>
  );
}
