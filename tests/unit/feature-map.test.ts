/**
 * docs/feature-map.md must describe every page route, so agents verifying a
 * page (and people describing one) share the same names for it. The verify-page
 * skill's feature files must name every journey, since agents pick what to run
 * from them.
 */

import routes from '~/routes';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, it, expect } from 'vitest';

const root = path.resolve(import.meta.dirname, '../..');

const featureMap = fs.readFileSync(path.join(root, 'docs/feature-map.md'), 'utf8');

function pageRoutes(): string[] {
  const pages = routes.filter((route) => route.file.endsWith('.tsx')).map((route) => '/' + (route.path ?? ''));
  return pages.filter((p) => p !== '/healthcheck' && p !== '/*');
}

const documented = new Set([...featureMap.matchAll(/^## (\S+)\s*$/gm)].map((m) => m[1]));

describe('feature map', () => {
  it('finds the page routes', () => {
    expect(pageRoutes().length).toBeGreaterThan(20);
  });

  it.each(pageRoutes())('documents %s in docs/feature-map.md', (route) => {
    expect(documented, `Add a "## ${route}" section to docs/feature-map.md`).toContain(route);
  });

  it('has no sections for routes that no longer exist', () => {
    const routes = new Set(pageRoutes());
    expect([...documented].filter((d) => !routes.has(d))).toEqual([]);
  });
});

const featuresDir = path.join(root, '.claude/skills/verify-page/features');
const journeysDir = path.join(root, 'scripts/journeys');
const withoutExtension = (dir: string, extension: string) =>
  fs
    .readdirSync(dir)
    .filter((file) => file.endsWith(extension) && file !== 'README.md')
    .map((file) => file.slice(0, -extension.length))
    .sort();

/** The index table's rows: the feature file each links to, and the journeys it lists. */
const indexed = new Map(
  [
    ...fs
      .readFileSync(path.join(featuresDir, 'README.md'), 'utf8')
      .matchAll(/^\| \[[^\]]+\]\(([^)]+)\.md\) \|[^|]*\|([^|]*)\|/gm),
  ].map(([, feature, cell]) => [feature, [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1])]),
);

const features = withoutExtension(journeysDir, '.mjs');

describe('journey docs', () => {
  it('has one feature file and one index row per journey file', () => {
    expect(features.length).toBeGreaterThan(10);
    expect(withoutExtension(featuresDir, '.md')).toEqual(features);
    expect([...indexed.keys()].sort()).toEqual(features);
  });

  it.each(features)('names every %s journey', async (feature) => {
    const module = await import(pathToFileURL(path.join(journeysDir, `${feature}.mjs`)).href);
    const journeys = Object.keys(module.default.journeys).sort();
    const doc = fs.readFileSync(path.join(featuresDir, `${feature}.md`), 'utf8');

    expect([...(indexed.get(feature) ?? [])].sort(), 'the index row in features/README.md').toEqual(journeys);
    expect(
      journeys.filter((name) => !doc.includes(`\`${name}\``)),
      `journeys missing from features/${feature}.md`,
    ).toEqual([]);
    expect(featureMap, 'the page’s section in docs/feature-map.md').toMatch(
      new RegExp(`--journey ${feature}(?![\\w-])`),
    );
  });

  it.each(features)('%s.md has the sections the contract asks for', (feature) => {
    const doc = fs.readFileSync(path.join(featuresDir, `${feature}.md`), 'utf8');
    expect([...doc.matchAll(/^## (.+)$/gm)].map((m) => m[1])).toEqual([
      'Sub-features',
      'How to get to it (user POV)',
      'Driving it with npm run verify',
      'Gotchas',
    ]);
  });
});
