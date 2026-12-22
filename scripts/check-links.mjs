#!/usr/bin/env node
/**
 * Follow every link, image and #anchor on every page and post.
 *
 *   npm run check:links                                   (the live site's own links)
 *   npm run check:links -- --external                     (links to other sites too)
 *   npm run check:links -- --site http://localhost:5173
 *
 * Reads the server's HTML, so links a page adds in the browser aren't seen.
 * Exit 1 when one of the site's own links is broken. Other sites come and go
 * and often refuse scripts, so theirs are only reported.
 */

import path from 'node:path';
import { listPages } from './lib/pages.mjs';

const argv = process.argv.slice(2);
const flag = (name, fallback) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : fallback);
const site = flag('site', 'https://tylerbarron.com').replace(/\/$/, '');
const external = argv.includes('--external');
const root = path.resolve(import.meta.dirname, '..');
const CONCURRENCY = 8;

const decode = (s) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"');

async function each(items, work) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (queue.length) await work(queue.shift());
    }),
  );
}

async function fetchPage(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; link-check)', Accept: 'text/html,*/*' },
        signal: AbortSignal.timeout(20_000),
      });
      const html = (response.headers.get('content-type') ?? '').includes('html') ? await response.text() : '';
      if (!html) await response.body?.cancel();
      return { status: response.status, html };
    } catch (error) {
      if (attempt === 2) return { status: 0, html: '', error: error.cause?.code ?? error.name };
    }
  }
}

/** The links and images in a page's markup. Scripts are left out: hydration data repeats and escapes URLs. */
function references(html, base) {
  const markup = html.replace(/<script\b[\s\S]*?<\/script>/g, '');
  const found = new Set();
  for (const [, tag, attributes] of markup.matchAll(/<(a|img|video|source|iframe|link)\b([^>]*)>/g)) {
    // Hints to open a connection, not something to fetch.
    if (tag === 'link' && /rel="(preconnect|dns-prefetch)"/.test(attributes)) continue;
    for (const [, value] of attributes.matchAll(/\s(?:href|src|poster)="([^"]*)"/g)) {
      const url = URL.canParse(decode(value), base) ? new URL(decode(value), base) : null;
      if (!url) found.add(`invalid:${value}`);
      else if (/^https?:$/.test(url.protocol)) found.add(url.href);
    }
  }
  return found;
}

const hasAnchor = (html, id) => html.includes(`id="${id}"`) || html.includes(`name="${id}"`);

/** href → the pages that use it. */
const uses = new Map();
const pages = new Map();
await each(listPages(root), async (route) => {
  const url = site + route;
  const page = await fetchPage(url);
  pages.set(url, page);
  if (!uses.has(url)) uses.set(url, new Set(['(site map)']));
  // Canonical and share links name the real site wherever the page is served from.
  const html = page.html.replaceAll('https://tylerbarron.com', site);
  for (const href of references(html, url)) uses.set(href, (uses.get(href) ?? new Set()).add(route));
});

const broken = [];
const unsure = [];
const internal = [...uses.keys()].filter((href) => href.startsWith(`${site}/`) || href === site);
const others = [...uses.keys()].filter((href) => !internal.includes(href));

await each(internal, async (href) => {
  const [url, hash] = href.split('#');
  const page = pages.get(url) ?? (await fetchPage(url));
  pages.set(url, page);
  if (page.status !== 200) broken.push([href, page.error ?? `HTTP ${page.status}`]);
  else if (hash && !hasAnchor(page.html, decodeURIComponent(hash))) broken.push([href, 'no such anchor']);
});
for (const href of others.filter((h) => h.startsWith('invalid:'))) broken.push([href, 'not a URL']);

const outside = others.filter((h) => !h.startsWith('invalid:'));
if (external)
  await each(outside, async (href) => {
    const { status, error } = await fetchPage(href.split('#')[0]);
    if (status >= 200 && status < 300) return;
    (status === 404 || status === 410 || error === 'ENOTFOUND' ? broken : unsure).push([
      href,
      error ?? `HTTP ${status}`,
    ]);
  });

const show = (list) => {
  for (const [href, why] of list.sort())
    console.log(`  ${why.padEnd(16)} ${href}\n${' '.repeat(19)}on ${[...uses.get(href)].slice(0, 4).join(', ')}`);
};
const ours = broken.filter(([href]) => internal.includes(href) || href.startsWith('invalid:'));
const theirs = broken.filter((b) => !ours.includes(b));
console.log(
  `${pages.size} pages and files, ${internal.length} links within the site, ${outside.length} to other sites.`,
);
if (ours.length) console.log(`\n✗ Broken on this site (${ours.length}):`);
show(ours);
if (theirs.length) console.log(`\n! Gone elsewhere (${theirs.length}):`);
show(theirs);
if (unsure.length) console.log(`\n? Would not answer a script (${unsure.length}):`);
show(unsure);
if (!ours.length) console.log('\n✓ Every link within the site works.');
process.exitCode = ours.length ? 1 : 0;
