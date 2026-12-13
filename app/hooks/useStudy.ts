import { useEffect, useState } from 'react';
import type { RepertoireStore } from '~/utils/openingBlitz/storage';
import { enroll, matches, type ReviewCard } from '~/utils/openingBlitz/reviews';
import { extend, recallGroups, type StudyLine } from '~/utils/openingBlitz/study';
import { pickOpponentEdge, type DrillIndex, type ScheduleState } from '~/utils/openingBlitz/scheduler';
import type { Repertoire } from '~/utils/openingBlitz/types';

export function useReviewCards(store: RepertoireStore, rep: Repertoire) {
  const [cards, setCards] = useState<ReviewCard[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    store
      .cards(rep.id)
      .then((rows) => {
        if (live) setCards(rows.filter((row) => matches(rep, row)));
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
  }, [store, rep]);
  const add = async (keys: string[], day: number) => {
    try {
      const rows = keys.map((key) => enroll(rep, key, day));
      await store.enroll(rows);
      setCards(await store.cards(rep.id));
    } catch {
      setError(true);
    }
  };
  return { cards, add, error };
}

export function useRecallReport(store: RepertoireStore, id: string) {
  const [report, setReport] = useState<ReturnType<typeof recallGroups>>([]);
  useEffect(() => {
    let live = true;
    store
      .getLog(id)
      .then((log) => {
        if (live) setReport(recallGroups(log.answers));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [store, id]);
  return report;
}

/** Give the player's move time to animate. Replaying or leaving cancels the pending reply. */
export function useStudyReply(
  index: DrillIndex,
  line: StudyLine,
  opponentKey: string | null,
  schedule: ScheduleState,
  setLine: (line: StudyLine) => void,
) {
  useEffect(() => {
    if (!opponentKey) return;
    const timer = setTimeout(() => {
      const edge = pickOpponentEdge(index, index.rep.nodes[opponentKey], schedule, Math.random);
      setLine({ ...line, path: extend(line.path, opponentKey, edge) });
    }, 450);
    return () => clearTimeout(timer);
  }, [index, line, opponentKey, schedule, setLine]);
}
