/**
 * The contracts against what is really out there: third-party APIs, files other
 * programs upload to the CDN, and this site's own public GET endpoints.
 *
 *   npm run check:live
 *
 * Read-only, but it needs the network, so it runs nightly instead of with the
 * unit tests. A failure means a page may be refusing data it should show.
 */

import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { features } from '~/contracts';
import { UpstreamPosition } from '~/contracts/chesser-guesser';

const SITE = process.env.LIVE_SITE ?? 'https://tylerbarron.com';

async function get(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  const text = await response.text();
  return { status: response.status, json: text ? JSON.parse(text) : undefined };
}

function expectFits(schema: z.ZodType, value: unknown) {
  const result = schema.safeParse(value);
  expect(result.success ? '' : z.prettifyError(result.error)).toBe('');
}

const data = features.flatMap((feature) => feature.data);

describe('third-party APIs', () => {
  const sources = data.filter((d) => d.store === 'third-party' && d.schema);
  it.each(sources.map((d) => [d.id, d] as const))('%s', async (id, { location, schema }) => {
    const { status, json } = await get(location.match(/https:\S+/)![0]);
    expect(status).toBe(200);
    // API Gateway wraps a JSON string in `body`. The puzzle service's contract
    // is for the wrapper, the cat tracker's for what's inside.
    if (id === 'chesser-guesser-puzzle-service') {
      expectFits(schema!, json);
      expectFits(UpstreamPosition, JSON.parse(json.body));
    } else expectFits(schema!, JSON.parse(json.body));
  });
});

describe('files on the CDN', () => {
  const files = data.filter((d) => d.store === 'cdn' && d.schema);
  it.each(files.map((d) => [d.id, d] as const))('%s', async (_, { location, schema }) => {
    const { status, json } = await get(SITE + location.split(' ')[0]);
    expect(status).toBe(200);
    expectFits(schema!, json);
  });
});

describe('public GET endpoints', () => {
  const callable = features
    .flatMap((feature) => feature.endpoints)
    // The rest need the id of a game, deck or poll.
    .filter((e) => e.method === 'GET' && (!e.query || e.query.safeParse({}).success));

  it('finds them', () => expect(callable.length).toBeGreaterThan(5));

  it.each(callable.map((e) => [e.path, e] as const))('%s', async (path, { responses }) => {
    const { status, json } = await get(SITE + path);
    expect(status).toBe(200);
    expectFits(responses[200].schema, json);
  });
});
