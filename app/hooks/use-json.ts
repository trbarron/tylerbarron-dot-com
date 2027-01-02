import { useEffect, useEffectEvent, useState } from 'react';
import { request } from '~/utils/request';

/**
 * Fetch a JSON file or endpoint in the browser. A null `url` waits; a new one
 * fetches again. `parse` turns the answer into `data`, and may throw to refuse it.
 *
 * @example
 * const { data, loading, failed } = useJson<Score[]>('/images/pizza-rating/pizza-network.json');
 */
export function useJson<T>(url: string | null, parse?: (answer: unknown) => T) {
  const [answer, setAnswer] = useState<{ url: string; data: T | null }>();
  const read = useEffectEvent((body: unknown) => (parse ? parse(body) : (body as T)));

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    request<unknown>(url, { signal: controller.signal })
      .then((body) => setAnswer({ url, data: read(body) }))
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.warn(`Couldn’t load ${url}:`, error);
        setAnswer({ url, data: null });
      });
    return () => controller.abort();
  }, [url]);

  const current = answer && answer.url === url ? answer : null;
  return {
    data: current?.data ?? null,
    loading: url !== null && !current,
    failed: current !== null && current.data === null,
  };
}
