import { useRef, useState, useSyncExternalStore } from 'react';
import { usePolling } from '~/hooks/use-polling';
import type { PollView } from '~/utils/book-club/types';
import { claimSession } from '~/utils/book-club/session';
import { errorMessage, request, RequestError } from '~/utils/request';

export const bookRequest = <T>(body: object, token = '') =>
  request<T>('/api/book-club/poll', { body, token, failed: 'Could not save. Try again.' });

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
    session === null ? 'Allow browser storage to keep your host link or voter session, then reload.' : '';
  const [poll, setPoll] = useState<PollView | null>(null);
  const [error, setError] = useState('');
  const [refreshError, setRefreshError] = useState('');
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  usePolling(
    async () => {
      const current = revision.current;
      try {
        const data = await request<PollView>(`/api/book-club/poll?id=${encodeURIComponent(id)}`, {
          token,
          cache: 'no-store',
          failed: 'Could not load this vote.',
        });
        if (current !== revision.current) return;
        if (host && !data.host) throw new Error('Open the private host link you saved when creating this vote.');
        setPoll(data);
        setRefreshError('');
      } catch (err) {
        if (current !== revision.current) return;
        if (err instanceof RequestError && err.status === 404) setPoll(null);
        setRefreshError(errorMessage(err));
      }
    },
    ready ? 5000 : null,
  );
  async function act(body: Record<string, unknown>) {
    revision.current += 1;
    setBusy(true);
    setError('');
    try {
      setPoll(await bookRequest<PollView>({ ...body, id }, token));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      revision.current += 1;
      setBusy(false);
    }
  }
  return { poll, token, error: storageError || error || refreshError, busy, act };
}
