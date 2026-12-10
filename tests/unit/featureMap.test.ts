/**
 * docs/feature-map.md must describe every page route, so agents verifying a
 * page (and people describing one) share the same names for it.
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';

const root = path.resolve(import.meta.dirname, '../..');
const routesSource = fs.readFileSync(path.join(root, 'app/routes.ts'), 'utf8');
const featureMap = fs.readFileSync(path.join(root, 'docs/feature-map.md'), 'utf8');

/** Paths of routes rendered by a page component (.tsx), not resource routes, redirects or the 404. */
function pageRoutes(): string[] {
  const pages = [...routesSource.matchAll(/route\('([^']+)',\s*'routes\/[^']+\.tsx'\)/g)].map((m) => `/${m[1]}`);
  if (/index\('routes\/_index\.tsx'\)/.test(routesSource)) pages.unshift('/');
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
