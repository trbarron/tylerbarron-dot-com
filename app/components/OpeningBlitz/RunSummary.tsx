import Button from '~/components/Button';
import Panel from '~/components/Panel';
import { accuracy, median } from '~/utils/openingBlitz/run';
import type { RunResult } from '~/utils/openingBlitz/types';

interface RunSummaryProps {
  result: RunResult;
  /** Practice misses, rather than a timed run. */
  review: boolean;
  personalBest: boolean;
  onPracticeMisses: () => void;
  onDrillAgain: () => void;
  onChangeSettings: () => void;
  onProgress: () => void;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-2 border-black p-3">
      <div className="text-xs font-bold tracking-wide text-gray-600 uppercase">{label}</div>
      <div className="font-mono text-2xl">{value}</div>
    </div>
  );
}

export default function RunSummary({
  result,
  review,
  personalBest,
  onPracticeMisses,
  onDrillAgain,
  onChangeSettings,
  onProgress,
}: RunSummaryProps) {
  const acc = accuracy(result.correct, result.attempts);
  const med = median(result.moveTimes);
  const practicable = result.misses.filter((m) => m.inBook);

  return (
    <div className="space-y-4">
      <Panel
        padded
        dark
        title={review ? 'Practice done' : result.struckOut ? 'Three strikes' : 'Run over'}
        aside={
          personalBest && <span className="font-neo text-xs font-extrabold tracking-wide uppercase">Personal best</span>
        }
      >
        <div className="font-neo space-y-4 text-black">
          {!review && (
            <div className="flex items-end justify-between gap-4 border-2 border-black bg-black p-4 text-white">
              <span className="text-xs font-bold tracking-wide uppercase">Score</span>
              <span className="font-mono text-5xl leading-none">{result.score.toLocaleString('en-US')}</span>
            </div>
          )}
          <div className={`grid grid-cols-2 gap-2 ${review ? 'sm:grid-cols-3' : 'sm:grid-cols-4'}`}>
            {review && <Stat label="Right first time" value={`${result.correct} / ${result.attempts}`} />}
            <Stat label="Lines" value={String(result.linesCompleted)} />
            <Stat label="Accuracy" value={acc === null ? '–' : `${acc}%`} />
            {!review && <Stat label="Median time" value={med === null ? '–' : `${(med / 1000).toFixed(1)}s`} />}
            {!review && <Stat label="Best streak" value={String(result.longestStreak)} />}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="lg" className="flex-1" onClick={onDrillAgain}>
              Drill again
            </Button>
            <Button size="lg" className="flex-1" onClick={onProgress}>
              Progress
            </Button>
            <Button size="lg" className="flex-1" onClick={onChangeSettings}>
              Change settings
            </Button>
          </div>
        </div>
      </Panel>

      {result.misses.length > 0 && (
        <Panel
          title="Missed positions"
          aside={
            practicable.length > 0 && (
              <Button size="sm" onClick={onPracticeMisses}>
                Practice misses
              </Button>
            )
          }
        >
          <ul className="divide-y-2 divide-black">
            {result.misses.map((m, i) => (
              <li key={i} className="font-neo space-y-1 p-4 text-sm">
                <p className="font-mono break-words">{m.line || 'Start'}</p>
                <p>
                  You: <strong className="font-mono">{m.played}</strong> · {m.inBook ? 'Book' : 'Stockfish'}:{' '}
                  <strong className="font-mono">{m.book.join(', ') || '–'}</strong>
                </p>
                {m.comment && <p className="text-gray-700">{m.comment}</p>}
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
