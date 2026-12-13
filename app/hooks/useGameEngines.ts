import { useEffect, useRef, useState } from 'react';
import type { DownloadProgress } from '~/utils/chess/maia/maiaEngine';
import type { GameEngines } from '~/utils/beyondTheBook/engines';

/**
 * Beyond the Book's engines, created on first use and stopped when the page
 * unmounts. Maia's download progress is reported while it loads.
 */
export function useGameEngines() {
  const engines = useRef<Promise<GameEngines> | null>(null);
  const [download, setDownload] = useState<DownloadProgress | null>(null);

  useEffect(
    () => () => {
      void engines.current?.then((e) => e.terminate());
      engines.current = null;
    },
    [],
  );

  const get = () =>
    (engines.current ??= import('~/utils/beyondTheBook/engines').then(({ createEngines }) =>
      createEngines(setDownload),
    ));

  return { get, download };
}
