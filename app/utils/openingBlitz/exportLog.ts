// Everything logged for a repertoire, as one JSON file to analyse elsewhere.

import type { RepertoireStore } from './storage';
import type { Repertoire } from './types';

/** Bumped when the file's shape changes. */
export const EXPORT_VERSION = 1;

export async function exportLog(store: RepertoireStore, rep: Repertoire) {
  const [log, stats] = await Promise.all([store.getLog(rep.id), store.getStats(rep.id)]);
  return {
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    repertoire: { id: rep.id, name: rep.name, side: rep.side },
    stats,
    ...log,
  };
}

/** Download the log as `opening-blitz-<name>.json`. */
export async function downloadLog(store: RepertoireStore, rep: Repertoire) {
  const data = await exportLog(store, rep);
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `opening-blitz-${
    rep.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'log'
  }.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
