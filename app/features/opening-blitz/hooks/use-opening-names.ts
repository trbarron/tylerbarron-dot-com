import { useEffect, useMemo, useState } from 'react';
import { loadOpeningNames, nameRepertoire, type NameTable, type OpeningName } from '../lib/opening-names';
import type { PositionKey, Repertoire } from '../lib/types';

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
