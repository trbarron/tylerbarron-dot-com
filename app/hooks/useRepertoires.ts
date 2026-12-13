import { useEffect, useMemo, useState } from 'react';
import { bookRevision } from '~/utils/openingBlitz/practiceLog';
import { useStoredValue } from '~/hooks/useStoredValue';
import {
  HISTORY_KEY,
  PREFS_KEY,
  forgetBest,
  memoryStore,
  openStore,
  parseHistory,
  parsePrefs,
  savePrefs,
  type RepertoireStore,
} from '~/utils/openingBlitz/storage';
import type { DrillConfig, Repertoire } from '~/utils/openingBlitz/types';

/**
 * Opening Blitz's saved repertoires (IndexedDB) and settings (localStorage).
 * `repertoires` is null until the browser's copy has loaded.
 */
export function useRepertoires() {
  const [store, setStore] = useState<RepertoireStore | null>(null);
  const [repertoires, setRepertoires] = useState<Repertoire[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      let s = await openStore();
      let list: Repertoire[];
      try {
        list = await s.list();
        for (const rep of list) {
          if (!rep.revision) rep.revision = await bookRevision(rep);
        }
      } catch {
        s = memoryStore();
        list = [];
      }
      if (cancelled) return;
      setStore(s);
      setRepertoires(list);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const prefsRaw = useStoredValue(PREFS_KEY);
  const prefs = useMemo(() => parsePrefs(prefsRaw), [prefsRaw]);
  const historyRaw = useStoredValue(HISTORY_KEY);
  const history = useMemo(() => parseHistory(historyRaw), [historyRaw]);

  const active = repertoires?.find((r) => r.id === prefs.activeId) ?? null;

  /** Save a repertoire (new, or replacing one with the same id) and make it the active one. */
  const save = async (rep: Repertoire) => {
    rep = { ...rep, revision: await bookRevision(rep) };
    await store?.put(rep);
    setRepertoires((list) => [...(list ?? []).filter((r) => r.id !== rep.id), rep]);
    savePrefs({ activeId: rep.id, config: { ...prefs.config, branches: null } });
  };

  const remove = async (id: string) => {
    await store?.remove(id);
    setRepertoires((list) => (list ?? []).filter((r) => r.id !== id));
    forgetBest(id);
    if (prefs.activeId === id) savePrefs({ ...prefs, activeId: null });
  };

  const rename = async (id: string, name: string) => {
    const rep = repertoires?.find((r) => r.id === id);
    if (!rep || !name.trim()) return;
    const renamed = { ...rep, name: name.trim() };
    await store?.put(renamed);
    setRepertoires((list) => (list ?? []).map((r) => (r.id === id ? renamed : r)));
  };

  const select = (id: string) => {
    if (id !== prefs.activeId) savePrefs({ activeId: id, config: { ...prefs.config, branches: null } });
  };

  const setConfig = (config: DrillConfig) => savePrefs({ ...prefs, config });

  return {
    store,
    repertoires,
    active,
    config: prefs.config,
    history,
    /** False when repertoires only last for this tab (no IndexedDB). */
    persistent: store?.persistent ?? true,
    save,
    remove,
    rename,
    select,
    setConfig,
  };
}
