import { useEffect, useState } from 'react';
import { openStore } from '~/utils/openingBlitz/storage';
import type { Repertoire } from '~/utils/openingBlitz/types';

/** The repertoires saved in Opening Blitz on this browser; [] if none or storage is blocked. */
export function useBookRepertoires(): Repertoire[] | null {
  const [reps, setReps] = useState<Repertoire[] | null>(null);
  useEffect(() => {
    let live = true;
    openStore()
      .then((store) => store.list())
      .then((list) => live && setReps(list))
      .catch(() => live && setReps([]));
    return () => {
      live = false;
    };
  }, []);
  return reps;
}
