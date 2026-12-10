import { useRef, useState, useSyncExternalStore } from 'react';
import { usePolling } from '~/hooks/usePolling';
import type { PollView } from '~/utils/bookClub/types';
import { claimSession } from '~/utils/bookClub/session';

export async function bookRequest(body: Record<string, unknown>, token = '') {
  const res = await fetch('/api/bookClub/poll', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Could not save. Please try again.');
  return data;
}
const noSubscription = () => () => {};

/** One vote's state for a host or voter page. Callers key it by vote and role, so a new vote starts fresh. */
export function useBookClub(id: string, host: boolean) {
  // undefined until hydrated (the server has no session), null if storage is blocked.
  const session = useSyncExternalStore(
    noSubscription,
    () => claimSession(id, host),
    () => undefined,
  );
  const token = session ?? '';
  const ready = typeof session === 'string';
  const storageError =
    session === null ? 'Please allow browser storage to keep your host link or voter session, then reload.' : '';
  const [poll, setPoll] = useState<PollView | null>(null);
  const [error, setError] = useState('');
  const [refreshError, setRefreshError] = useState('');
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  usePolling(
    async () => {
      const current = revision.current;
      try {
        const res = await fetch(`/api/bookClub/poll?id=${encodeURIComponent(id)}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          cache: 'no-store',
        });
        const data = await res.json();
        if (current !== revision.current) return;
        if (!res.ok) {
          if (res.status === 404) setPoll(null);
          throw new Error(data.error ?? 'Could not load this vote.');
        }
        if (host && !data.host) throw new Error('Open the private host link you saved when creating this vote.');
        setPoll(data);
        setRefreshError('');
      } catch (err) {
        if (current === revision.current) setRefreshError(err instanceof Error ? err.message : 'Could not refresh.');
      }
    },
    ready ? 5000 : null,
  );
  async function act(body: Record<string, unknown>) {
    revision.current += 1;
    setBusy(true);
    setError('');
    try {
      setPoll(await bookRequest({ ...body, id }, token));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      revision.current += 1;
      setBusy(false);
    }
  }
  return { poll, token, error: storageError || error || refreshError, busy, act };
}
