// Run a user journey from scripts/journeys/<feature>.mjs in a real browser and
// keep the evidence: a screenshot after every step, plus report.json.
//
// A journey module's default export:
//   {
//     route: '/chesser-guesser',          // where open() goes by default
//     redis: true,                          // writes data: run against a scratch Redis
//     visits: ['/opening-blitz'],           // other features' pages a journey also opens
//     files: { '/images/a.json': {…} },     // JSON the dev server answers in place of the CDN
//     upstreams: [{ label, url }],          // outside services the doctor GETs (read-only)
//     journeys: {
//       'endless-guess': async ({ page, newPage, step, open, expect, redis, origin, width }) => { … },
//     },
//   }
// Inside a journey, wrap each user action and the result it must produce in
// step('what the user does', async () => { …act…; await expect(…).… }).
// newPage('voter') opens another person's browser (own storage); pass
// { on: thatPage } to step() to screenshot it instead of the main page.
// A failed step screenshots the page as it was and ends that journey.

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from '@playwright/test';
import { watchPage, settle } from './page-watch.mjs';
import { widthLabel } from './pr-screenshots.mjs';

const journeysDir = (root) => path.join(root, 'scripts', 'journeys');

export const listFeatures = (root) =>
  fs
    .readdirSync(journeysDir(root))
    .filter((f) => f.endsWith('.mjs'))
    .map((f) => f.replace(/\.mjs$/, ''))
    .sort();

/** Load "feature" (every journey in it) or "feature/journey". */
export async function loadFeature(root, spec) {
  const [feature, only] = spec.split('/');
  const file = path.join(journeysDir(root), `${feature}.mjs`);
  if (!fs.existsSync(file))
    throw new Error(`no journeys for "${feature}". Available: ${listFeatures(root).join(', ')}`);
  const mod = (await import(pathToFileURL(file).href)).default;
  const names = only ? [only] : Object.keys(mod.journeys);
  const unknown = names.filter((n) => !mod.journeys[n]);
  if (unknown.length)
    throw new Error(`"${feature}" has no journey "${unknown[0]}". It has: ${Object.keys(mod.journeys).join(', ')}`);
  return { feature, ...mod, selected: names };
}

/**
 * Load a feature's pages once before its journeys. On a fresh dev server Vite
 * finds lazily imported dependencies only when a page asks for them, then
 * re-bundles and reloads the page, which would land in the middle of a step.
 */
export async function warmUp(browser, origin, feature) {
  for (const route of [feature.route, ...(feature.visits ?? [])]) {
    const page = await browser.newPage();
    try {
      await page.goto(origin + route, { waitUntil: 'load', timeout: 60_000 });
      await settle(page);
      await page.waitForTimeout(1_000);
      await settle(page);
    } catch {
      // The journey itself reports anything that is really broken.
    } finally {
      await page.close();
    }
  }
}

class StepFailed extends Error {}

// Playwright's assertion messages carry colour codes and a long call log.
const firstLines = (message, n = 6) =>
  message
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b\[[0-9;]*m/g, '')
    .split('\n')
    .filter((line) => line.trim())
    .slice(0, n)
    .join('\n');

const slug = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50);

/** Run one journey at one width in a fresh browser context (empty storage). */
export async function runJourney({ browser, origin, feature, name, width, out, redis, failureScreenshots = false }) {
  const dir = path.join(out, 'journeys', `${feature.feature}-${name}-${widthLabel(width)}`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  // Each journey starts from an empty database it owns (scratch Redis only).
  if (redis) await redis.client.flushdb();

  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  const problems = watchPage(page, origin);
  const steps = [];

  // Other people in the same journey (a voter, an opponent): each gets a browser
  // profile of their own, watched like the main page and closed at the end.
  const others = [];
  const newPage = async (who) => {
    const otherContext = await browser.newContext({ viewport: { width, height: 900 } });
    const other = await otherContext.newPage();
    others.push({ who, page: other, context: otherContext, problems: watchPage(other, origin) });
    return other;
  };

  const shoot = (file, target = page) =>
    target.screenshot({ path: file, fullPage: true, animations: 'disabled', caret: 'hide' });
  /** `on`: the page to screenshot after this step, when it isn't the main one. */
  const step = async (title, fn, { on } = {}) => {
    const file = path.join(dir, `${String(steps.length + 1).padStart(2, '0')}-${slug(title)}.png`);
    try {
      await fn();
      if (!failureScreenshots) await shoot(file, on);
      steps.push({ title, ok: true, screenshot: failureScreenshots ? undefined : file });
    } catch (error) {
      await shoot(file, on).catch(() => {});
      steps.push({ title, ok: false, error: firstLines(error.message), screenshot: file });
      throw new StepFailed(title);
    }
  };
  const open = async (route = feature.route) => {
    // CI picks journeys by the pages they declare (scripts/ci-gates.mjs), so an undeclared one would go untested.
    if (![feature.route, ...(feature.visits ?? [])].some((page) => route.startsWith(page)))
      throw new Error(`${route} is another feature's page: list it in this journey file's \`visits\``);
    const response = await page.goto(origin + route, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    if (!response?.ok()) throw new Error(`${route} returned HTTP ${response?.status() ?? 'unknown'}`);
    // Hydration has to finish before clicks do anything.
    await page.waitForLoadState('load');
    await settle(page);
  };

  try {
    await feature.journeys[name]({ page, newPage, step, open, expect, redis: redis?.client, origin, width });
  } catch (error) {
    if (!(error instanceof StepFailed))
      steps.push({ title: '(outside a step)', ok: false, error: firstLines(error.message) });
  } finally {
    // Browser problems can fail a journey even when every step succeeded.
    if (failureScreenshots && (problems.length || steps.some((s) => !s.ok && !s.screenshot)))
      await shoot(path.join(dir, 'failure.png')).catch(() => {});
    if (failureScreenshots)
      for (const [index, other] of others.entries())
        if (other.problems.length) await shoot(path.join(dir, `failure-${index + 1}.png`), other.page).catch(() => {});
    await context.close();
    for (const other of others) {
      problems.push(...other.problems.map((p) => `${other.who}: ${p}`));
      await other.context.close();
    }
  }
  const result = { journey: `${feature.feature}/${name}`, width, steps, problems, dir };
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(result, null, 2));
  return result;
}
