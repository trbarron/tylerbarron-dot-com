import { useMemo } from 'react';
import Button from '~/components/Button';
import Panel from '~/components/Panel';
import { useOpeningNames } from '~/hooks/useOpeningNames';
import { useRecallReport } from '~/hooks/useStudy';
import { useRepertoireStats } from '~/hooks/useRepertoireStats';
import {
  MIN_ANSWERS,
  SLOW_MS,
  STRONG_ACCURACY,
  WEAK_ACCURACY,
  accuracyOf,
  repertoireProgress,
  type Grade,
  type Totals,
} from '~/utils/openingBlitz/progress';
import { downloadLog } from '~/utils/openingBlitz/exportLog';
import { RECENT_ANSWERS } from '~/utils/openingBlitz/stats';
import type { RepertoireStore } from '~/utils/openingBlitz/storage';
import type { PositionKey, Repertoire } from '~/utils/openingBlitz/types';

interface ProgressViewProps {
  rep: Repertoire;
  store: RepertoireStore;
  onPractice: (keys: PositionKey[]) => void;
  onBack: () => void;
}

const GRADE_LABEL: Record<Grade, string> = { weak: 'Weak', shaky: 'Shaky', strong: 'Strong', new: 'New' };
const GRADE_CLASS: Record<Grade, string> = {
  weak: 'bg-black text-white',
  shaky: 'border-2 border-black',
  strong: 'border-2 border-black',
  new: 'text-gray-600',
};

const pct = (t: Totals) => {
  const a = accuracyOf(t);
  return a === null ? '–' : `${Math.round(a * 100)}%`;
};
const secs = (ms: number | null) => (ms === null ? '–' : `${(ms / 1000).toFixed(1)}s`);

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-2 border-black p-3">
      <div className="text-xs font-bold tracking-wide text-gray-600 uppercase">{label}</div>
      <div className="font-mono text-2xl">{value}</div>
    </div>
  );
}

/** Where the player is strong and weak in a repertoire, from the drill's practice stats. */
export default function ProgressView({ rep, store, onPractice, onBack }: ProgressViewProps) {
  const recall = useRecallReport(store, rep.id);
  const stats = useRepertoireStats(store, rep.id);
  const names = useOpeningNames(rep);
  const progress = useMemo(() => stats && repertoireProgress(rep, stats, names), [rep, stats, names]);

  return (
    <div className="space-y-4">
      <Panel
        dark
        title="Progress"
        subtitle={rep.name}
        aside={
          <Button size="sm" onClick={onBack}>
            Back
          </Button>
        }
      >
        <div className="font-neo p-4 text-black">
          {!progress ? (
            <p className="text-sm text-gray-600">Loading…</p>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <Stat label="Practised" value={`${progress.practised}/${progress.positions}`} />
              <Stat label="Accuracy" value={pct(progress)} />
              <Stat label="Avg. time" value={secs(progress.avgMs)} />
            </div>
          )}
          {progress && !progress.practised && <p className="mt-3 text-sm">No practice yet in timed drills.</p>}
          {progress && (
            <div className="mt-3">
              <Button size="sm" onClick={() => void downloadLog(store, rep).catch(() => {})}>
                Download data
              </Button>
            </div>
          )}
        </div>
      </Panel>

      {recall.length > 0 && (
        <Panel title="Scheduled recall" padded>
          <p className="mb-2 text-sm">First answers when due, grouped by days since the last scheduled attempt.</p>
          <ul className="divide-y divide-black">
            {recall.map((row) => (
              <li key={row.label} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <strong>{row.label}</strong>
                <span>
                  {row.correct}/{row.total} right · {row.keys.size} distinct positions
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {progress && progress.practised > 0 && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Panel title="Openings">
            <p className="font-neo border-b-2 border-black px-4 py-2 text-xs text-gray-600">
              Graded on each position&rsquo;s last {RECENT_ANSWERS} answers. Strong: {STRONG_ACCURACY * 100}%+ right in
              under {SLOW_MS / 1000} s, ready for deeper lines. Weak: under {WEAK_ACCURACY * 100}% right. New: under{' '}
              {MIN_ANSWERS} answers.
            </p>
            <ul className="font-neo divide-y-2 divide-black">
              {progress.openings.map((o) => (
                <li key={o.name} className="space-y-1 px-4 py-3 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0">
                      <span className="font-bold">{o.name}</span>{' '}
                      {o.eco && <span className="font-mono text-xs text-gray-600">{o.eco}</span>}
                    </span>
                    <span className={`shrink-0 px-2 text-xs font-bold uppercase ${GRADE_CLASS[o.grade]}`}>
                      {GRADE_LABEL[o.grade]}
                    </span>
                  </div>
                  <p className="text-gray-700">
                    {o.practised} / {o.positions} positions · {pct(o)} right · {secs(o.avgMs)}
                  </p>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel
            title="Weakest positions"
            aside={
              progress.weakest.length > 0 && (
                <Button size="sm" onClick={() => onPractice(progress.weakest.map((p) => p.key))}>
                  Practice these
                </Button>
              )
            }
          >
            {progress.weakest.length ? (
              <ul className="font-neo divide-y-2 divide-black">
                {progress.weakest.map((p) => (
                  <li key={p.key} className="space-y-1 px-4 py-3 text-sm">
                    <p className="font-mono break-words">{p.line || 'Starting position'}</p>
                    <p>
                      Book: <strong className="font-mono">{p.book.join(', ')}</strong> · {p.seen - p.missed} of last{' '}
                      {p.seen} right · {secs(p.avgMs)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="font-neo p-4 text-sm">No misses or slow answers yet.</p>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
