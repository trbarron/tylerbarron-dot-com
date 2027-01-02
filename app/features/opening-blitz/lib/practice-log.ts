import type { Repertoire, RunLog, StoredAnswer } from './types';

/** Historical game rows from before Beyond the Book was removed. */
export interface LegacyGameLog {
  game: { id: string; startedAt: number; [key: string]: unknown };
  [key: string]: unknown;
}

export type PracticeEvent =
  | { kind: 'run'; data: RunLog }
  | { kind: 'answer'; data: StoredAnswer & { eventId: string } }
  | { kind: 'game'; data: LegacyGameLog };

export interface PracticeRow {
  version: 1;
  device: string;
  event: PracticeEvent;
}

export const PAGE = 10;

/** The move graph, independent of the file name, comments and PGN line order. */
export async function bookRevision(rep: Repertoire) {
  if (!globalThis.crypto?.subtle) return undefined;
  const moves = Object.keys(rep.nodes)
    .sort()
    .map((key) => [key, rep.nodes[key].edges.map((e) => e.uci).sort()]);
  const bytes = new TextEncoder().encode(JSON.stringify([rep.side, rep.rootKey, moves]));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** A run can be uploaded at start and finish. Always prefer the finished snapshot. */
export function combinedLog(username: string, rows: PracticeRow[]) {
  const runs = new Map<string, RunLog & { device: string }>();
  const answers = [];
  const games = [];
  for (const { device, event } of rows) {
    if (event.kind === 'run') {
      const run = event.data;
      if (runs.get(run.id)?.endedAt == null) runs.set(run.id, { ...run, device });
    } else if (event.kind === 'answer') answers.push({ ...event.data, device });
    else games.push({ ...event.data, device });
  }
  return {
    version: 2,
    username,
    exportedAt: new Date().toISOString(),
    runs: [...runs.values()].sort((a, b) => a.startedAt - b.startedAt),
    answers: answers.sort((a, b) => a.at - b.at),
    games: games.sort((a, b) => a.game.startedAt - b.game.startedAt),
  };
}
