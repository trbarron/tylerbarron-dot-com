import { afterEach, expect, it, vi } from 'vitest';
import { errorMessage, request, RequestError } from '~/utils/request';

const answer = (body: string, status = 200) => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(body, { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};
const refusal = (promise: Promise<unknown>): Promise<RequestError> =>
  promise.then(
    () => expect.fail(),
    (err) => err,
  );

afterEach(() => vi.unstubAllGlobals());

it('gets JSON', async () => {
  const fetchMock = answer('{"games":[]}');
  expect(await request('/api/x')).toEqual({ games: [] });
  expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'GET', body: undefined });
});

it('posts a body as JSON, with the token', async () => {
  const fetchMock = answer('{}');
  await request('/api/x', { body: { a: 1 }, token: 'secret' });
  const [, init] = fetchMock.mock.calls[0];
  expect(init).toMatchObject({ method: 'POST', body: '{"a":1}' });
  expect(Object.fromEntries(init.headers)).toEqual({
    'content-type': 'application/json',
    authorization: 'Bearer secret',
  });
});

it('leaves a form’s content type to the browser', async () => {
  const fetchMock = answer('{}');
  const body = new FormData();
  await request('/api/x', { body });
  expect(fetchMock.mock.calls[0][1].body).toBe(body);
  expect([...fetchMock.mock.calls[0][1].headers]).toEqual([]);
});

it('throws the server’s reason, status and body', async () => {
  answer('{"error":"Deck is full.","limit":5}', 409);
  const err = await refusal(request('/api/x', { failed: 'Could not save.' }));
  expect(err).toBeInstanceOf(RequestError);
  expect(err).toMatchObject({ message: 'Deck is full.', status: 409, body: { limit: 5 } });
});

it.each([
  ['an HTML error page', '<h1>Bad gateway</h1>', 502],
  ['an error without a reason', '{}', 500],
  ['a success that isn’t JSON', '<p>Hello</p>', 200],
])('throws the caller’s message for %s', async (_, body, status) => {
  answer(body, status);
  expect(await refusal(request('/api/x', { failed: 'Could not save.' }))).toMatchObject({
    message: 'Could not save.',
    status,
  });
});

it('says when the server can’t be reached or is too slow', async () => {
  for (const err of [new TypeError('Failed to fetch'), new DOMException('timed out', 'TimeoutError')]) {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(err));
    expect(await refusal(request('/api/x'))).toMatchObject({
      message: 'Couldn’t reach the server. Try again.',
      status: 0,
    });
  }
});

it('passes an abort through', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('stop', 'AbortError')));
  expect(await refusal(request('/api/x'))).toMatchObject({ name: 'AbortError' });
});

it('shows an error’s message, and a plain one for anything else', () => {
  expect(errorMessage(new Error('Deck is full.'))).toBe('Deck is full.');
  expect(errorMessage('nope')).toBe('Something went wrong. Try again.');
});
