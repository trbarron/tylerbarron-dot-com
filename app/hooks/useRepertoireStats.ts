import { useEffect, useState } from 'react';
import type { RepertoireStore } from '~/utils/openingBlitz/storage';
import type { PositionStats } from '~/utils/openingBlitz/types';

/** A repertoire's per-position practice stats, read when it mounts (null while loading). */
export function useRepertoireStats(store: RepertoireStore, id: string): PositionStats | null {
  const [loaded, setLoaded] = useState<{ id: string; stats: PositionStats } | null>(null);
  useEffect(() => {
    let live = true;
    store
      .getStats(id)
      .catch(() => ({}))
      .then((stats) => live && setLoaded({ id, stats }));
    return () => {
      live = false;
    };
  }, [store, id]);
  return loaded?.id === id ? loaded.stats : null;
}
