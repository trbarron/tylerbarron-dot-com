import { useEffect, useRef, useState } from 'react';
import type { DownloadProgress } from '~/utils/chess/maia/maia-engine';
import type { GameEngines } from '~/utils/beyond-the-book/engines';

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
    (engines.current ??= import('~/utils/beyond-the-book/engines').then(({ createEngines }) =>
      createEngines(setDownload),
    ));

  return { get, download };
}
