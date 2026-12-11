import { useEffect, useMemo, useState } from 'react';
import { loadOpeningNames, nameRepertoire, type NameTable, type OpeningName } from '~/utils/openingBlitz/openingNames';
import type { PositionKey, Repertoire } from '~/utils/openingBlitz/types';

/** Opening names for a repertoire's positions, once the name table has loaded (null until then, or if it fails). */
export function useOpeningNames(rep: Repertoire): Map<PositionKey, OpeningName> | null {
  const [table, setTable] = useState<NameTable | null>(null);
  useEffect(() => {
    let live = true;
    loadOpeningNames()
      .then((t) => live && setTable(t))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return useMemo(() => table && nameRepertoire(rep, table), [rep, table]);
}
