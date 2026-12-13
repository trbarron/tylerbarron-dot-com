import { useEffect, useRef } from 'react';
import { newId } from '~/utils/openingBlitz/pgnTree';
import type { RepertoireStore } from '~/utils/openingBlitz/storage';
import type { Repertoire, AnswerLog, RunLog, RunResult } from '~/utils/openingBlitz/types';

type Start = Omit<RunLog, 'id' | 'startedAt' | 'endedAt' | 'result'>;

function logFailure(error: unknown) {
  console.error('Opening Blitz could not save practice history', error);
}

/** One mounted drill owns one log. Save answers as they arrive, including
 * answers from drills that are left before their summary. */
export function useBlitzRunLog(store: RepertoireStore, rep: Repertoire, answers: AnswerLog[] | undefined) {
  const run = useRef<RunLog | null>(null);
  const queued = useRef(0);

  const start = (options: Start) => {
    const { name, side, revision } = rep;
    run.current = {
      ...options,
      bookSnapshot: { name, side, revision },
      id: newId(),
      startedAt: Date.now(),
      endedAt: null,
      result: null,
    };
    queued.current = 0;
    void store.putRun(run.current).catch(logFailure);
  };

  useEffect(() => {
    if (!run.current || !answers) return;
    while (queued.current < answers.length) {
      void store.addAnswer(run.current, answers[queued.current++]).catch(logFailure);
    }
  }, [answers, store]);

  const finish = ({ misses: _misses, moveTimes: _moveTimes, ...result }: RunResult) => {
    if (!run.current) return;
    void store.putRun({ ...run.current, endedAt: Date.now(), result }).catch(logFailure);
  };

  return { start, finish };
}
