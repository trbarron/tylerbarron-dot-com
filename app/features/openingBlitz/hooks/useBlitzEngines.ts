import { useEffect, useRef, useState } from 'react';
import type { DownloadProgress } from '~/utils/chess/maia/maiaEngine';
import type { BlitzEngines } from '../lib/engines';
import { loadFrequencies, opponentChoices, planFrequencies, type FrequencyTable } from '../lib/frequencies';
import type { DrillIndex } from '../lib/scheduler';
import type { DrillConfig, RunLog } from '../lib/types';

interface Opponent {
  status: RunLog['engines'] | 'loading';
  weights?: FrequencyTable;
  missingData?: boolean;
}

/** Prepare the run before starting its clock. A fully covered book needs no model. */
export function useBlitzEngines(config: DrillConfig, timed: boolean, index: DrillIndex) {
  const engines = useRef<BlitzEngines | null>(null);
  const [opponent, setOpponent] = useState<Opponent>({ status: 'loading' });
  const [download, setDownload] = useState<DownloadProgress | null>(null);

  useEffect(() => {
    let cancelled = false;
    let created: BlitzEngines | null = null;
    async function prepare(): Promise<Opponent> {
      if (!timed) return { status: 'off' };
      const book = config.replyMode === 'lichess' ? opponentChoices(index) : null;
      const table = book?.choices.size ? await loadFrequencies(config.elo).catch(() => null) : {};
      const plan = book && planFrequencies(book, table ?? {});
      const data = { weights: plan?.weights, missingData: table === null };
      const needMaia = config.deviations || (plan?.needsMaia ?? config.maiaWeighting);
      if (cancelled || !needMaia) return { ...data, status: 'off' };
      try {
        const { BlitzEngines } = await import('../lib/engines');
        if (cancelled) return { status: 'off' };
        created = new BlitzEngines({ maia: true, stockfish: config.deviations, onProgress: setDownload });
        await created.ready();
        // Filtered starts are chosen synchronously. Resolve just their missing
        // weights here; later replies can ask Maia on the opponent's turn.
        if (plan) {
          for (const key of plan.missingStarts) {
            if (cancelled) return { status: 'off' };
            plan.weights[key] = await created.probabilities(index.rep.nodes[key].fen, config.elo).catch(() => ({}));
          }
        }
        if (!cancelled) engines.current = created;
        return { ...data, status: 'ready' };
      } catch {
        return { ...data, status: 'failed' };
      }
    }
    void prepare().then((result) => !cancelled && setOpponent(result));
    return () => {
      cancelled = true;
      created?.terminate();
      engines.current = null;
    };
  }, [config, index, timed]);

  return { engines, ...opponent, download };
}
