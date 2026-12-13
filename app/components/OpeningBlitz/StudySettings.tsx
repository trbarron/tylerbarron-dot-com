import { useMemo, useState } from 'react';
import Button from '~/components/Button';
import { TextField } from '~/components/Field';
import { useRepertoireStats } from '~/hooks/useRepertoireStats';
import { useReviewCards } from '~/hooks/useStudy';
import { useNow } from '~/hooks/useNow';
import { dueKeys, localDay, REVIEW_LIMIT } from '~/utils/openingBlitz/reviews';
import { isForcedStart } from '~/utils/openingBlitz/stats';
import { buildIndex, pathTo, type DrillIndex } from '~/utils/openingBlitz/scheduler';
import { moveNumber, pickStudyStart, studyStarts, type StudyPlan } from '~/utils/openingBlitz/study';
import type { RepertoireStore } from '~/utils/openingBlitz/storage';
import { CLOCK_SECONDS } from '~/utils/openingBlitz/types';

interface Props {
  index: DrillIndex;
  disabled: boolean;
  store: RepertoireStore;
  onStart: (plan: StudyPlan) => void;
}

export default function StudySettings({ index, disabled, store, onStart }: Props) {
  const { rep } = index;
  const stats = useRepertoireStats(store, rep.id);
  const { cards, add, error } = useReviewCards(store, rep);
  const day = localDay(useNow(30000));
  const [requested, setRequested] = useState<string | null>(null);
  const first = moveNumber(rep, Number(rep.nodes[rep.rootKey].turn !== rep.side));
  const number = Number(requested ?? first);
  const { starts, deepest, limited } = useMemo(() => studyStarts(index, number), [index, number]);
  const valid = Number.isSafeInteger(number) && number >= first;
  const count = valid && !disabled ? starts.length : 0;
  // Cards for the forced first move may predate the rule that stopped making them.
  const due = useMemo(
    () =>
      dueKeys(
        (cards ?? []).filter((c) => !isForcedStart(rep, c.key)),
        day,
        stats ?? {},
      ),
    [rep, cards, day, stats],
  );
  const old = useMemo(() => {
    const scheduled = new Set(cards?.map((c) => c.key));
    return Object.keys(stats ?? {}).filter(
      (k) =>
        !scheduled.has(k) && !isForcedStart(rep, k) && rep.nodes[k]?.turn === rep.side && rep.nodes[k].edges.length,
    );
  }, [rep, cards, stats]);
  const start = () => {
    if (!count || !stats) return;
    const initial = pickStudyStart(
      starts,
      { stats, clockMs: CLOCK_SECONDS * 1000, seenThisRun: new Set() },
      Math.random,
    );
    onStart({ index, starts, initial, stats, due: false });
  };
  const review = () => {
    if (!stats || !due.length) return;
    const all = buildIndex(rep, null);
    const queue = due.slice(0, REVIEW_LIMIT).map((key) => ({ key, path: pathTo(all, key) }));
    onStart({ index: all, starts: queue, initial: queue[0], stats, due: true });
  };

  return (
    <>
      <div className="flex items-end gap-4">
        <TextField
          className="w-32 shrink-0"
          type="number"
          inputMode="numeric"
          min={first}
          label="Start at move"
          value={requested ?? first}
          onChange={(e) => setRequested(e.target.value)}
        />
        <p aria-live="polite" className="font-neo pb-2 text-sm">
          {disabled
            ? 'Select an opening.'
            : !index.decisions.length
              ? 'No moves to study.'
              : !valid
                ? 'Enter a whole number from ' + first + '.'
                : count
                  ? count + (count === 1 ? ' starting position' : ' starting positions')
                  : 'Last available move: ' + deepest}
        </p>
      </div>
      {limited && <p className="font-neo text-sm">Study limit reached. Narrow the opening filter.</p>}
      <Button variant="primary" size="lg" className="w-full" disabled={!count || !stats} onClick={start}>
        Start study
      </Button>
      <div className="space-y-2 border-t-2 border-black pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-neo text-sm font-bold uppercase">Due today · {cards ? due.length : '–'}</span>
          <Button size="sm" disabled={!stats || !due.length} onClick={review}>
            Review due
          </Button>
        </div>
        <p className="font-neo text-sm text-gray-700">
          {error
            ? 'Could not load scheduled reviews.'
            : due.length
              ? 'All openings · ' +
                Math.min(REVIEW_LIMIT, due.length) +
                ' positions this session' +
                (due.length > REVIEW_LIMIT ? ' · ' + (due.length - REVIEW_LIMIT) + ' remaining' : '')
              : 'Review positions from Study and timed drills starting the next day.'}
        </p>
        {cards && old.length > 0 && (
          <Button size="sm" onClick={() => void add(old, day)}>
            Add previously practised positions ({old.length})
          </Button>
        )}
      </div>
    </>
  );
}
