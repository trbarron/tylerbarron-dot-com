import { useEffect, useState } from 'react';
import { openStore } from '~/features/opening-blitz/lib/storage';
import type { Repertoire } from '~/features/opening-blitz/lib/types';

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
