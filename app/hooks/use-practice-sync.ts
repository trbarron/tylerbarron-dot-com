import { useEffect, useState } from 'react';
import { readStorage, writeStorage } from '~/utils/browser-storage';
import { useStoredValue } from './use-stored-value';
import { GAMES_KEY, parseGames, settledGames } from '~/features/beyond-the-book/lib/game';
import { parsePlayer, PLAYER_KEY } from '~/features/opening-blitz/lib/leaderboard';
import { newId } from '~/features/opening-blitz/lib/pgn-tree';
import { LOG_CHANGED, openStore, type RepertoireStore } from '~/features/opening-blitz/lib/storage';
import { combinedLog, type PracticeRow } from '~/features/opening-blitz/lib/practice-log';
import { request, RequestError } from '~/utils/request';

const OWNER = 'openingBlitz:sync';
const DEVICE = 'openingBlitz:device';

async function post(
  token: string,
  body: object,
  signal?: AbortSignal,
): Promise<{ saved?: boolean; rows?: PracticeRow[]; next?: string }> {
  const timeout = AbortSignal.timeout(20000);
  try {
    return await request('/api/opening-blitz/practice', {
      body: { ...body, token },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (err) {
    const tooLarge = err instanceof RequestError && err.status === 413;
    if (!tooLarge || !('events' in body) || !Array.isArray(body.events) || body.events.length < 2) throw err;
    const mid = Math.floor(body.events.length / 2);
    const first = await post(token, { ...body, events: body.events.slice(0, mid) }, signal);
    if (!first.saved) throw new Error('Missing receipt');
    return post(token, { ...body, events: body.events.slice(mid) }, signal);
  }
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
    let saved = settledGames(parseGames(games));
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
        const device = readStorage(DEVICE) ?? newId();
        if (!writeStorage(DEVICE, device)) throw new Error('No persistent storage');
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
      if (!writeStorage(OWNER, enabled ? null : username)) return setError('Can’t save sync settings.');
      setStatus('pending');
      setError('');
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
