import { useEffect, useState } from 'react';
import { storageChanged, useStoredValue } from './useStoredValue';
import { GAMES_KEY, parseGames } from '~/utils/beyondTheBook/game';
import { parsePlayer, PLAYER_KEY } from '~/features/openingBlitz/lib/leaderboard';
import { newId } from '~/features/openingBlitz/lib/pgnTree';
import { LOG_CHANGED, openStore, type RepertoireStore } from '~/features/openingBlitz/lib/storage';
import { combinedLog, type PracticeRow } from '~/features/openingBlitz/lib/practiceLog';

const OWNER = 'openingBlitz:sync';
const DEVICE = 'openingBlitz:device';

async function post(
  token: string,
  body: object,
  signal?: AbortSignal,
): Promise<{ saved?: boolean; rows?: PracticeRow[]; next?: string }> {
  const timeout = AbortSignal.timeout(20000);
  const res = await fetch('/api/openingBlitz/practice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, token }),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (res.status === 413 && 'events' in body && Array.isArray(body.events) && body.events.length > 1) {
    const mid = Math.floor(body.events.length / 2);
    const first = await post(token, { ...body, events: body.events.slice(0, mid) }, signal);
    if (!first.saved) throw new Error('Missing receipt');
    return post(token, { ...body, events: body.events.slice(mid) }, signal);
  }
  if (!res.ok) throw new Error('Practice log unavailable');
  return res.json();
}

async function download(token: string, username: string) {
  const rows: PracticeRow[] = [];
  let after: string | undefined;
  do {
    const page = await post(token, { action: 'read', after });
    if (!page.rows) throw new Error('Missing log page');
    rows.push(...page.rows);
    after = page.next;
  } while (after);
  const blob = new Blob([JSON.stringify(combinedLog(username, rows))], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'practice-' + username + '.json';
  a.click();
  URL.revokeObjectURL(a.href);
}

let connection: Promise<RepertoireStore> | undefined;

/** One opted-in name per browser. Reopening either game resumes the same journal. */
export function usePracticeSync() {
  const player = parsePlayer(useStoredValue(PLAYER_KEY));
  const username = player?.username;
  const token = player?.token;
  const owner = useStoredValue(OWNER);
  const games = useStoredValue(GAMES_KEY);
  const enabled = !!username && owner === username;
  const [status, setStatus] = useState<'pending' | 'synced' | 'failed'>('pending');
  const [retry, setRetry] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!enabled || !token || !username) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    let running = false;
    let pending = false;
    let saved = parseGames(games);
    const send = async () => {
      if (signal.aborted || running) return;
      running = true;
      setStatus('pending');
      try {
        const store = await (connection ??= openStore());
        if (!store.changes || !store.acknowledge) {
          connection = undefined;
          throw new Error('No persistent storage');
        }
        const device = localStorage.getItem(DEVICE) ?? newId();
        localStorage.setItem(DEVICE, device);
        do {
          pending = false;
          const { events, cursor, more } = await store.changes(username, saved);
          saved = [];
          signal.throwIfAborted();
          if (events.length) {
            const receipt = await post(token, { action: 'append', device, events }, signal);
            if (!receipt.saved) throw new Error('Missing receipt');
          }
          await store.acknowledge(username, cursor);
          pending ||= more;
        } while (pending && !signal.aborted);
        if (!signal.aborted) setStatus('synced');
      } catch {
        if (!signal.aborted) {
          setStatus('failed');
          timer = setTimeout(send, 30000);
        }
      } finally {
        running = false;
      }
    };
    const schedule = () => {
      if (running) {
        pending = true;
        return;
      }
      clearTimeout(timer);
      setStatus('pending');
      timer = setTimeout(send, 400);
    };
    void send();
    window.addEventListener(LOG_CHANGED, schedule);
    window.addEventListener('online', schedule);
    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener(LOG_CHANGED, schedule);
      window.removeEventListener('online', schedule);
    };
  }, [enabled, username, token, games, retry]);

  return {
    enabled,
    status,
    error,
    exporting,
    toggle: () => {
      if (!username) return;
      try {
        if (enabled) localStorage.removeItem(OWNER);
        else localStorage.setItem(OWNER, username);
        setStatus('pending');
        setError('');
        storageChanged();
      } catch {
        setError('Can’t save sync settings.');
      }
    },
    retry: () => setRetry((n) => n + 1),
    download: async () => {
      if (!token || !username) return;
      setExporting(true);
      setError('');
      try {
        await download(token, username);
      } catch {
        setError('Couldn’t download the practice log.');
      } finally {
        setExporting(false);
      }
    },
  };
}
