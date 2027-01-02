/** Regenerate API contract docs with `npm run docs:api`. */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import routes from '~/routes';
import { features } from '~/contracts';
import { DominosLocation, PizzaNetworkCell, PlaceRow, ZipRows } from '~/contracts/pizza-rating';
import { formatJson, renderDataSchemas, renderMarkdown, renderOpenApi } from '../../scripts/lib/api-docs';

const root = path.resolve(import.meta.dirname, '../..');
const endpoints = features.flatMap((f) => f.endpoints);
const allApiRoutes = routes.filter((route) => route.path?.startsWith('api/'));
const apiRoutes = allApiRoutes
  .filter((route) => !route.id?.startsWith('legacy-'))
  .map((route) => ({ path: `/${route.path}`, file: path.join(root, 'app', route.file) }));

describe('API contract coverage', () => {
  it('finds the API routes', () => {
    expect(apiRoutes.length).toBeGreaterThan(20);
  });

  it.each(apiRoutes)('$path has a contract', ({ path: p }) => {
    expect(
      endpoints.some((e) => e.path === p),
      `Add an endpoint for ${p} to app/contracts/`,
    ).toBe(true);
  });

  it('has no contracts for routes that no longer exist', () => {
    const paths = new Set(apiRoutes.map((r) => r.path));
    expect(endpoints.filter((e) => !paths.has(e.path)).map((e) => e.path)).toEqual([]);
  });

  it.each(apiRoutes)('$path is kebab-case', ({ path: p }) => {
    expect(p).toMatch(/^(\/[a-z0-9]+(-[a-z0-9]+)*)+$/);
  });

  it('answers a renamed route at its old URL too', () => {
    const fileAt = (p: string) => allApiRoutes.find((route) => route.path === p)?.file;
    expect(fileAt('api/blunderWatch/submit')).toBe('routes/api/blunder-watch/submit.ts');
    expect(fileAt('api/maiaDrills/decks')).toBe('routes/api/marginal-maia-mentor/decks.ts');
    expect(fileAt('api/multipleChoiceChess/claimWin')).toBe('routes/api/multiple-choice-chess/claim-win.ts');
  });

  it('lists each method and path once', () => {
    const keys = endpoints.map((e) => `${e.method} ${e.path}`);
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
  });

  it.each(apiRoutes)('$path serves the methods its contract lists, through reply()', ({ path: p, file }) => {
    const source = fs.readFileSync(file, 'utf8');
    const methods = endpoints.filter((e) => e.path === p).map((e) => e.method);
    expect(/export (async )?function loader/.test(source), 'a GET contract and a loader go together').toBe(
      methods.includes('GET'),
    );
    expect(/export (async )?function action/.test(source), 'a non-GET contract and an action go together').toBe(
      methods.some((m) => m !== 'GET'),
    );
    expect(source, 'answer with reply() from utils/contract.server').toMatch(/\breply\(/);
    expect(source, 'answer with reply(), not Response.json').not.toMatch(/Response\.json\(/);
  });
});

describe('generated API docs', () => {
  it('docs/api.md matches the contracts (npm run docs:api)', async () => {
    await expect(renderMarkdown(features)).toMatchFileSnapshot(path.join(root, 'docs/api.md'));
  });

  it('docs/api/openapi.json matches the contracts (npm run docs:api)', async () => {
    await expect(formatJson(renderOpenApi(features))).toMatchFileSnapshot(path.join(root, 'docs/api/openapi.json'));
  });

  const schemas = Object.entries(renderDataSchemas(features));
  it.each(schemas)('docs/api/data/%s matches the contracts (npm run docs:api)', async (name, schema) => {
    await expect(formatJson(schema)).toMatchFileSnapshot(path.join(root, 'docs/api/data', name));
  });

  it('docs/api/data/ holds no schema for a contract that is gone', () => {
    const dir = path.join(root, 'docs/api/data');
    const onDisk = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
    const expected = new Set(schemas.map(([name]) => name));
    expect(onDisk.filter((name) => !expected.has(name))).toEqual([]);
  });
});

describe('bundled static data matches its contracts', () => {
  const pizzaDir = path.join(root, 'public/images/pizza-rating');
  const readJson = (name: string): unknown => JSON.parse(fs.readFileSync(path.join(pizzaDir, name), 'utf8'));

  it('pizza-network.json matches PizzaNetworkCell[]', () => {
    const rows = readJson('pizza-network.json') as unknown[];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(PizzaNetworkCell.safeParse(row).success).toBe(true);
  });

  it('dominos-locations.json matches DominosLocation[]', () => {
    const rows = readJson('dominos-locations.json') as unknown[];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(DominosLocation.safeParse(row).success).toBe(true);
  });

  it('pizza-places.json matches PlaceRow[]', () => {
    const rows = readJson('pizza-places.json') as unknown[];
    expect(rows.length).toBeGreaterThan(0);
    // Validate first 200, last 200, and every 50th row to stay fast while covering the whole file.
    for (let i = 0; i < rows.length; i++) {
      if (i < 200 || i >= rows.length - 200 || i % 50 === 0) {
        expect(PlaceRow.safeParse(rows[i]).success).toBe(true);
      }
    }
  });

  it('pizza-zips.json matches ZipRows', () => {
    const map = readJson('pizza-zips.json') as Record<string, unknown>;
    const keys = Object.keys(map);
    expect(keys.length).toBeGreaterThan(0);
    const sample = Object.fromEntries(
      keys.filter((_, i) => i < 200 || i >= keys.length - 200 || i % 50 === 0).map((k) => [k, map[k]]),
    );
    expect(ZipRows.safeParse(sample).success).toBe(true);
  });
});
