// Every page of the site that a visitor can open without creating anything first.

import fs from 'node:fs';
import path from 'node:path';

/**
 * Pages without parameters from docs/feature-map.md, which
 * tests/unit/featureMap.test.ts keeps equal to the routes, plus every blog
 * post. Games and votes need someone to start them: the journeys cover those.
 */
export function listPages(root) {
  const map = fs.readFileSync(path.join(root, 'docs', 'feature-map.md'), 'utf-8');
  const pages = [...map.matchAll(/^## (\/\S*)\s*$/gm)].map((m) => m[1]).filter((p) => !p.includes(':'));
  const posts = fs
    .readdirSync(path.join(root, 'posts'))
    .filter((f) => f.endsWith('.mdx'))
    .map((f) => `/blog/${f.replace(/\.mdx$/, '')}`);
  return [...pages, ...posts];
}
