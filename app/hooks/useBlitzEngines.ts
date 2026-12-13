import { useEffect, useRef, useState } from 'react';
import type { DownloadProgress } from '~/utils/chess/maia/maiaEngine';
import type { BlitzEngines } from '~/utils/openingBlitz/engines';
import type { DrillConfig, RunLog } from '~/utils/openingBlitz/types';

type EngineStatus = RunLog['engines'] | 'loading';

/** Load Maia and Stockfish when this run needs them. */
export function useBlitzEngines(config: DrillConfig, timed: boolean) {
  const needMaia = timed && (config.maiaWeighting || config.deviations);
  const needStockfish = timed && config.deviations;
  const engines = useRef<BlitzEngines | null>(null);
  const [status, setStatus] = useState<EngineStatus>(needMaia ? 'loading' : 'off');
  const [download, setDownload] = useState<DownloadProgress | null>(null);

  useEffect(() => {
    if (!needMaia) return;
    let cancelled = false;
    let created: BlitzEngines | null = null;
    import('~/utils/openingBlitz/engines')
      .then(async ({ BlitzEngines }) => {
        if (cancelled) return;
        created = new BlitzEngines({ maia: true, stockfish: needStockfish, onProgress: setDownload });
        await created.ready();
        if (cancelled) return;
        engines.current = created;
        setStatus('ready');
      })
      .catch(() => !cancelled && setStatus('failed'));
    return () => {
      cancelled = true;
      created?.terminate();
      engines.current = null;
    };
  }, [needMaia, needStockfish]);

  return { engines, status, download };
}
