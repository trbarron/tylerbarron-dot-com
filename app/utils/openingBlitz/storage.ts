// Where Opening Blitz keeps things, all in the browser. Repertoire graphs and
// per-position practice stats go in IndexedDB: a big Chessbook export compiles
// to megabytes, more than localStorage holds. Settings, the active repertoire
// and best scores are small and go in localStorage. Without IndexedDB (some
// private modes) everything lives in memory for the session.

import { storageChanged } from '~/hooks/useStoredValue';
import {
  CLOCK_CHOICES,
  DEFAULT_CONFIG,
  ELO_MAX,
  ELO_MIN,
  type ClockSeconds,
  type DrillConfig,
  type PositionStats,
  type Repertoire,
} from './types';

const DB_NAME = 'opening-blitz-db';
const DB_VERSION = 1;
const REPERTOIRES = 'repertoires';
const STATS = 'stats';

export const PREFS_KEY = 'openingBlitz:prefs';
export const HISTORY_KEY = 'openingBlitz:history';

export interface RepertoireStore {
  /** False when IndexedDB is unavailable and nothing outlives the tab. */
  persistent: boolean;
  list(): Promise<Repertoire[]>;
  put(rep: Repertoire): Promise<void>;
  remove(id: string): Promise<void>;
  getStats(id: string): Promise<PositionStats>;
  putStats(id: string, stats: PositionStats): Promise<void>;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(REPERTOIRES)) db.createObjectStore(REPERTOIRES, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STATS)) db.createObjectStore(STATS, { keyPath: 'repertoireId' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
}

function idbStore(db: IDBDatabase): RepertoireStore {
  const tx = (names: string[], mode: IDBTransactionMode) => db.transaction(names, mode);
  const done = (t: IDBTransaction) =>
    new Promise<void>((resolve, reject) => {
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error ?? new Error('Transaction aborted'));
    });
  return {
    persistent: true,
    async list() {
      const all = await request(tx([REPERTOIRES], 'readonly').objectStore(REPERTOIRES).getAll());
      return (all as Repertoire[]).sort((a, b) => a.createdAt - b.createdAt);
    },
    async put(rep) {
      const t = tx([REPERTOIRES], 'readwrite');
      t.objectStore(REPERTOIRES).put(rep);
      await done(t);
    },
    async remove(id) {
      const t = tx([REPERTOIRES, STATS], 'readwrite');
      t.objectStore(REPERTOIRES).delete(id);
      t.objectStore(STATS).delete(id);
      await done(t);
    },
    async getStats(id) {
      const row = (await request(tx([STATS], 'readonly').objectStore(STATS).get(id))) as
        { stats: PositionStats } | undefined;
      return row?.stats ?? {};
    },
    async putStats(id, stats) {
      const t = tx([STATS], 'readwrite');
      t.objectStore(STATS).put({ repertoireId: id, stats });
      await done(t);
    },
  };
}

export function memoryStore(): RepertoireStore {
  const reps = new Map<string, Repertoire>();
  const stats = new Map<string, PositionStats>();
  return {
    persistent: false,
    list: async () => [...reps.values()].sort((a, b) => a.createdAt - b.createdAt),
    put: async (rep) => void reps.set(rep.id, rep),
    remove: async (id) => {
      reps.delete(id);
      stats.delete(id);
    },
    getStats: async (id) => stats.get(id) ?? {},
    putStats: async (id, s) => void stats.set(id, s),
  };
}

/** IndexedDB if this browser allows it, otherwise memory. */
export async function openStore(): Promise<RepertoireStore> {
  try {
    if (typeof indexedDB === 'undefined') return memoryStore();
    return idbStore(await openDb());
  } catch {
    return memoryStore();
  }
}

export interface Prefs {
  activeId: string | null;
  config: DrillConfig;
}

export interface RunRecord {
  repertoireId: string;
  score: number;
  at: number;
}

export interface History {
  /** Best score per repertoire. */
  best: Record<string, number>;
  /** The latest runs, newest first. */
  runs: RunRecord[];
}

const MAX_RUNS = 50;

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: settings just won't be remembered.
  }
  storageChanged();
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/** Settings from storage, with anything missing or out of range back at its default. */
export function parsePrefs(raw: string | null): Prefs {
  let value: unknown = null;
  try {
    value = raw ? JSON.parse(raw) : null;
  } catch {
    value = null;
  }
  const v = isObject(value) ? value : {};
  const c = isObject(v.config) ? v.config : {};
  const clocks = isObject(c.clock) ? c.clock : {};
  const clock = (v: unknown): ClockSeconds => (CLOCK_CHOICES.includes(v as ClockSeconds) ? (v as ClockSeconds) : 5);
  const elo =
    typeof c.elo === 'number' && c.elo >= ELO_MIN && c.elo <= ELO_MAX
      ? Math.round(c.elo / 100) * 100
      : DEFAULT_CONFIG.elo;
  return {
    activeId: typeof v.activeId === 'string' ? v.activeId : null,
    config: {
      clock: { board: clock(clocks.board), type: clock(clocks.type) },
      inputMode: c.inputMode === 'type' ? 'type' : 'board',
      hideCoordinates: c.hideCoordinates === true,
      mode: c.mode === 'full' ? 'full' : 'sprint',
      branches:
        Array.isArray(c.branches) && c.branches.every((b) => typeof b === 'string') ? (c.branches as string[]) : null,
      maiaWeighting: c.maiaWeighting === true,
      elo,
      deviations: c.deviations === true,
    },
  };
}

export function savePrefs(prefs: Prefs) {
  writeJson(PREFS_KEY, prefs);
}

export function parseHistory(raw: string | null): History {
  let value: unknown = null;
  try {
    value = raw ? JSON.parse(raw) : null;
  } catch {
    value = null;
  }
  const v = isObject(value) ? value : {};
  const best: Record<string, number> = {};
  if (isObject(v.best)) {
    for (const [id, score] of Object.entries(v.best)) if (typeof score === 'number') best[id] = score;
  }
  const runs = Array.isArray(v.runs)
    ? v.runs.filter(
        (r): r is RunRecord =>
          isObject(r) && typeof r.repertoireId === 'string' && typeof r.score === 'number' && typeof r.at === 'number',
      )
    : [];
  return { best, runs };
}

/** Record a finished run. Returns whether it beat the repertoire's best. */
export function recordRun(repertoireId: string, score: number): boolean {
  const history = parseHistory(JSON.stringify(readJson(HISTORY_KEY)));
  const previous = history.best[repertoireId];
  const isBest = score > 0 && (previous === undefined || score > previous);
  writeJson(HISTORY_KEY, {
    best: isBest ? { ...history.best, [repertoireId]: score } : history.best,
    runs: [{ repertoireId, score, at: Date.now() }, ...history.runs].slice(0, MAX_RUNS),
  });
  return isBest;
}

/** Drop a deleted repertoire's best score. */
export function forgetBest(repertoireId: string) {
  const history = parseHistory(JSON.stringify(readJson(HISTORY_KEY)));
  if (!(repertoireId in history.best)) return;
  const best = { ...history.best };
  delete best[repertoireId];
  writeJson(HISTORY_KEY, { ...history, best });
}
