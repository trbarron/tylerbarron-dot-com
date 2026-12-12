// Where Opening Blitz keeps things in the browser (the leaderboard's player
// and the API calls are in leaderboard.ts). Repertoire graphs, per-position
// practice stats and the log of every run and answer go in IndexedDB: a big
// Chessbook export compiles to megabytes, more than localStorage holds. Settings, the active repertoire
// and best scores are small and go in localStorage. Without IndexedDB (some
// private modes) everything lives in memory for the session.

import { storageChanged } from '~/hooks/useStoredValue';
import {
  DEFAULT_CONFIG,
  ELO_MAX,
  ELO_MIN,
  type AnswerLog,
  type DrillConfig,
  type PositionStats,
  type Repertoire,
  type RunLog,
  type StoredAnswer,
} from './types';

const DB_NAME = 'opening-blitz-db';
const DB_VERSION = 2;
const REPERTOIRES = 'repertoires';
const STATS = 'stats';
const RUNS = 'runs';
const ANSWERS = 'answers';
const BY_REPERTOIRE = 'repertoireId';

/** A repertoire's run and answer log, oldest first. */
export interface PracticeLog {
  runs: RunLog[];
  answers: StoredAnswer[];
}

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
  /** Save a run's log entry (when it starts, and again when it ends). */
  putRun(run: RunLog): Promise<void>;
  addAnswers(run: Pick<RunLog, 'id' | 'repertoireId'>, answers: AnswerLog[]): Promise<void>;
  getLog(repertoireId: string): Promise<PracticeLog>;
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
      if (!db.objectStoreNames.contains(RUNS)) {
        db.createObjectStore(RUNS, { keyPath: 'id' }).createIndex(BY_REPERTOIRE, 'repertoireId');
      }
      if (!db.objectStoreNames.contains(ANSWERS)) {
        db.createObjectStore(ANSWERS, { autoIncrement: true }).createIndex(BY_REPERTOIRE, 'repertoireId');
      }
    };
    req.onsuccess = () => {
      // Let a newer version of the page in another tab upgrade the database.
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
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
      const t = tx([REPERTOIRES, STATS, RUNS, ANSWERS], 'readwrite');
      t.objectStore(REPERTOIRES).delete(id);
      t.objectStore(STATS).delete(id);
      for (const name of [RUNS, ANSWERS]) {
        const cursor = t.objectStore(name).index(BY_REPERTOIRE).openKeyCursor(IDBKeyRange.only(id));
        cursor.onsuccess = () => {
          if (!cursor.result) return;
          t.objectStore(name).delete(cursor.result.primaryKey);
          cursor.result.continue();
        };
      }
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
    async putRun(run) {
      const t = tx([RUNS], 'readwrite');
      t.objectStore(RUNS).put(run);
      await done(t);
    },
    async addAnswers(run, answers) {
      const t = tx([ANSWERS], 'readwrite');
      for (const a of answers) t.objectStore(ANSWERS).add({ ...a, runId: run.id, repertoireId: run.repertoireId });
      await done(t);
    },
    async getLog(repertoireId) {
      const t = tx([RUNS, ANSWERS], 'readonly');
      const only = IDBKeyRange.only(repertoireId);
      const [runs, answers] = await Promise.all([
        request(t.objectStore(RUNS).index(BY_REPERTOIRE).getAll(only)),
        request(t.objectStore(ANSWERS).index(BY_REPERTOIRE).getAll(only)),
      ]);
      return {
        runs: (runs as RunLog[]).sort((a, b) => a.startedAt - b.startedAt),
        answers: answers as StoredAnswer[],
      };
    },
  };
}

export function memoryStore(): RepertoireStore {
  const reps = new Map<string, Repertoire>();
  const stats = new Map<string, PositionStats>();
  const runs = new Map<string, RunLog>();
  let answers: StoredAnswer[] = [];
  return {
    persistent: false,
    list: async () => [...reps.values()].sort((a, b) => a.createdAt - b.createdAt),
    put: async (rep) => void reps.set(rep.id, rep),
    remove: async (id) => {
      reps.delete(id);
      stats.delete(id);
      for (const run of runs.values()) if (run.repertoireId === id) runs.delete(run.id);
      answers = answers.filter((a) => a.repertoireId !== id);
    },
    getStats: async (id) => stats.get(id) ?? {},
    putStats: async (id, s) => void stats.set(id, s),
    putRun: async (run) => void runs.set(run.id, run),
    addAnswers: async (run, more) => {
      answers.push(...more.map((a) => ({ ...a, runId: run.id, repertoireId: run.repertoireId })));
    },
    getLog: async (id) => ({
      runs: [...runs.values()].filter((r) => r.repertoireId === id).sort((a, b) => a.startedAt - b.startedAt),
      answers: answers.filter((a) => a.repertoireId === id),
    }),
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
  const elo =
    typeof c.elo === 'number' && c.elo >= ELO_MIN && c.elo <= ELO_MAX
      ? Math.round(c.elo / 100) * 100
      : DEFAULT_CONFIG.elo;
  return {
    activeId: typeof v.activeId === 'string' ? v.activeId : null,
    config: {
      inputMode: c.inputMode === 'type' ? 'type' : 'board',
      branches:
        Array.isArray(c.branches) && c.branches.every((b) => typeof b === 'string') ? (c.branches as string[]) : null,
      maiaWeighting: c.maiaWeighting !== false,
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
