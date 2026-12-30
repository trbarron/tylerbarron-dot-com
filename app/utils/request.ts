const FAILED = 'Something went wrong. Try again.';

/** A request the server refused or didn't answer. `message` can be shown to people as is. */
export class RequestError extends Error {
  constructor(
    message: string,
    /** The response's status, or 0 when there was no response. */
    readonly status: number,
    /** The response's JSON, if it had any. */
    readonly body: Record<string, unknown> | null = null,
  ) {
    super(message);
    this.name = 'RequestError';
  }
}

interface RequestOptions {
  /** Defaults to GET, or POST with a `body`. */
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Sent as JSON, except FormData. */
  body?: object;
  /** Sent as a bearer token. */
  token?: string;
  signal?: AbortSignal;
  cache?: RequestCache;
  /** The error's message when the server doesn't give one. */
  failed?: string;
}

/**
 * Fetch JSON, from the site's own endpoints or elsewhere. Throws a RequestError unless it
 * answers with success and JSON; aborting `signal` throws the abort instead.
 */
export async function request<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const { body, token, signal, cache, failed = FAILED } = options;
  const headers = new Headers();
  if (body && !(body instanceof FormData)) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let res: Response;
  let text: string;
  try {
    res = await fetch(url, {
      method: options.method ?? (body ? 'POST' : 'GET'),
      headers,
      body: body && !(body instanceof FormData) ? JSON.stringify(body) : body,
      signal,
      cache,
    });
    text = await res.text();
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new RequestError('Couldn’t reach the server. Try again.', 0);
  }

  const data = parseObject(text);
  if (res.ok && data) return data as T;
  throw new RequestError(typeof data?.error === 'string' ? data.error : failed, res.status, data);
}

/** Null for anything else, such as the HTML error page of a proxy in front of the server. */
function parseObject(text: string): Record<string, unknown> | null {
  try {
    const data: unknown = JSON.parse(text);
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** What to show people for a caught error. */
export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : FAILED;
}
