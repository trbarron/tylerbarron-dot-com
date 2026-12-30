#!/usr/bin/env node
/**
 * Run pages of this checkout in a real browser and report what went wrong:
 * uncaught errors, console errors, failed same-origin requests, horizontal
 * overflow at phone width, and the server-rendered HTML a crawler gets.
 * Saves a screenshot per page and width for a person (or agent) to look at.
 *
 *   npm run verify -- --route /pizza-rating
 *   npm run verify -- --route / --route /writing --widths 1280,390
 *   npm run verify -- --route all                            (every page and post, on a scratch Redis)
 *   npm run verify -- --route /chesser-guesser --click "text=Start" --wait "[data-board]"
 *   npm run verify -- --route /blunder-watch --env-file ../other/.env   (pages that read Redis)
 *
 *   npm run verify -- --journey chesser-guesser              (drive a feature, scripts/journeys/)
 *   npm run verify -- --journey chesser-guesser/ranked-day
 *   npm run verify -- --doctor                               (read-only: can verification run here?)
 *
 * Exit code 1 when any check fails. Routes and what each page does: docs/feature-map.md.
 * Journeys and how to drive each feature: .claude/skills/verify-page/features/.
 *
 * Options
 *   --route <path>        page to check (repeatable; default /; `all` is every page)
 *   --widths <list>       viewport widths (default from pr-screenshots.config.json: 1280,390)
 *   --journey <name>      run a feature's journeys, or one as feature/journey (repeatable;
 *                         `all` runs every feature's).
 *                         Journeys that write data get a scratch Redis and their own dev
 *                         server (default port 5199), never the database in .env.
 *   --failure-screenshots  only capture journey failures (default: every step)
 *   --doctor              check the browser, redis-server, the checkout and the port; start nothing
 *   --click <selector>    click after load, in order (repeatable); errors after clicking count too
 *   --wait <selector>     wait for this to be visible before checking (default: config readySelector)
 *   --local <url>         dev server origin (default: config localUrl)
 *   --reuse-server        use a server already answering at --local (--doctor says whether it is this checkout)
 *   --env-file <path>     lend the dev server only the config's envKeys (REDIS_URL…) from this file
 *   --out <dir>           where screenshots go (default: $TMPDIR/verify-page/<branch>)
 *   --json                print the report as JSON
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { startDevServer, stopDevServer } from './lib/dev-server.mjs';
import { doctor } from './lib/doctor.mjs';
import { listFeatures, loadFeature, runJourney, warmUp } from './lib/journeys.mjs';
import { settle, watchPage } from './lib/page-watch.mjs';
import { listPages } from './lib/pages.mjs';
import { startScratchRedis, stopScratchRedis } from './lib/scratch-redis.mjs';
import { readCaptureConfig, captureWidths, widthLabel, readyForCapture } from './lib/pr-screenshots.mjs';

const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const flags = (name) => argv.flatMap((a, i) => (a === `--${name}` ? [argv[i + 1]] : []));

const root = path.resolve(import.meta.dirname, '..');
const config = readCaptureConfig(root);
const journeySpecs = flags('journey').flatMap((spec) => (spec === 'all' ? listFeatures(root) : [spec]));
const allPages = flags('route').includes('all');
const routes = allPages ? listPages(root) : flags('route').length ? flags('route') : journeySpecs.length ? [] : ['/'];
const widths = captureWidths(flag('widths', config.widths ?? [1280, 390]));
const clicks = flags('click');
const waitFor = flag('wait', config.readySelector);
let local = flag('local', config.localUrl).replace(/\/$/, '');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: root }).toString().trim().replace(/\//g, '-');
const out = flag('out', path.join(os.tmpdir(), 'verify-page', branch));
const failureScreenshots = argv.includes('--failure-screenshots');
const asJson = argv.includes('--json');

const env = { ...process.env };
const envFile = flag('env-file');
if (envFile) {
  const keys = config.envKeys ?? [];
  for (const line of fs.readFileSync(path.resolve(envFile), 'utf-8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && keys.includes(m[1])) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
}

/** What a crawler gets: the HTML must be complete without JavaScript. */
async function checkServerRender(route) {
  const response = await fetch(local + route, {
    headers: { 'User-Agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)' },
    signal: AbortSignal.timeout(30_000),
  });
  const body = await response.text();
  const problems = [];
  if (response.status !== 200) problems.push(`server render returned HTTP ${response.status}`);
  else if (!body.includes('<footer')) problems.push('server-rendered HTML has no <footer> (render failed part way?)');
  if (!/<title>[^<]+<\/title>/.test(body)) problems.push('server-rendered HTML has no <title>');
  return problems;
}

async function checkInBrowser(browser, route, width) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const problems = watchPage(page, local);

  const response = await page.goto(local + route, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  if (!response?.ok()) problems.push(`page returned HTTP ${response?.status() ?? 'unknown'}`);
  try {
    // Wait for the client code to load and hydrate before readyForCapture
    // touches the DOM (it sets images to eager loading); changing attributes
    // first shows up as a hydration mismatch that isn't the page's fault.
    await page.waitForLoadState('load');
    await settle(page);
    await readyForCapture(page, waitFor);
    for (const selector of clicks) {
      await page.locator(selector).first().click({ timeout: 10_000 });
      await readyForCapture(page);
      await settle(page);
    }
  } catch (error) {
    problems.push(error.message.split('\n')[0]);
  }

  const overflow = await page.evaluate(() => {
    const el = document.scrollingElement ?? document.documentElement;
    return el.scrollWidth - el.clientWidth;
  });
  if (overflow > 1) problems.push(`page scrolls sideways by ${overflow}px at ${width}px wide`);

  const name = `${route === '/' ? 'home' : route.replace(/^\//, '').replace(/[^\w-]+/g, '_')}-${widthLabel(width)}.png`;
  const screenshot = path.join(out, name);
  await page.screenshot({ path: screenshot, fullPage: true, animations: 'disabled', caret: 'hide' });
  await page.close();
  return { problems, screenshot };
}

if (argv.includes('--doctor')) {
  const checks = await doctor({ root, origin: local });
  const mark = { ok: '✓', warn: '!', fail: '✗' };
  if (asJson) console.log(JSON.stringify({ ok: !checks.some((c) => c.status === 'fail'), checks }, null, 2));
  else for (const c of checks) console.log(`${mark[c.status]} ${c.label}: ${c.detail}`);
  process.exit(checks.some((c) => c.status === 'fail') ? 1 : 0);
}

const features = [];
for (const spec of journeySpecs) features.push(await loadFeature(root, spec));
const needsRedis = allPages || features.some((f) => f.redis);
if (needsRedis) {
  if (argv.includes('--reuse-server'))
    throw new Error(
      'Journeys that write data, and --route all, start their own dev server on a scratch Redis; drop --reuse-server.',
    );
  // A port of its own, so a dev server you already run on the usual one doesn't block this.
  if (!flag('local')) local = 'http://localhost:5199';
}

let server = null;
let browser = null;
let redis = null;
const cleanup = async () => {
  const [b, s, r] = [browser, server, redis];
  browser = server = redis = null;
  await b?.close().catch(() => {});
  stopDevServer(s);
  stopScratchRedis(r);
};
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    void cleanup().finally(() => process.exit(1));
  });

const report = [];
const journeyResults = [];
try {
  if (needsRedis) {
    redis = await startScratchRedis({ onSpawn: (child) => (redis = { process: child }) });
    // The app reads REDIS_URL before REDIS_TLS_URL; drop the latter so nothing can fall through to production.
    env.REDIS_URL = redis.url;
    delete env.REDIS_TLS_URL;
    // Nor may a test entry email anyone.
    delete env.CAMEL_NOTIFY_TOPIC_ARN;
    delete env.POKEMON_CUP_EMAIL;
    if (!asJson) console.log(`scratch Redis at ${redis.url}`);
  }
  const files = Object.assign({}, ...features.map((f) => f.files));
  fs.mkdirSync(out, { recursive: true });
  if (Object.keys(files).length) {
    // Named for the port: CI runs one of these per width into the same folder.
    env.JOURNEY_FILES = path.join(out, `files-${new URL(local).port}.json`);
    fs.writeFileSync(env.JOURNEY_FILES, JSON.stringify(files));
    // Empty beats .env, so the site asks this server for them instead of the CDN.
    env.VITE_CDN_URL = '';
  }
  await startDevServer({
    root,
    origin: local,
    command: config.startCommand,
    env,
    reuse: argv.includes('--reuse-server'),
    log: asJson ? () => {} : console.log,
    onSpawn: (spawned) => {
      server = spawned;
    },
  });
  browser = await chromium.launch();
  for (const route of routes) {
    report.push({ route, check: 'server render', problems: await checkServerRender(route) });
    for (const width of widths) {
      let { problems, screenshot } = await checkInBrowser(browser, route, width);
      // Vite re-bundled mid-load, on finding a dependency no earlier page used. That's the dev server, not the page.
      if (problems.some((p) => p.includes('Outdated Optimize Dep')))
        ({ problems, screenshot } = await checkInBrowser(browser, route, width));
      report.push({ route, check: `browser ${widthLabel(width)}`, problems, screenshot });
    }
  }
  for (const feature of features) {
    await warmUp(browser, local, feature);
    for (const name of feature.selected)
      for (const width of widths) {
        const result = await runJourney({
          browser,
          origin: local,
          feature,
          name,
          width,
          out,
          redis,
          failureScreenshots,
        });
        journeyResults.push(result);
        if (!asJson) printJourney(result);
      }
  }
} finally {
  await cleanup();
}

function printJourney({ journey, width, steps, problems, dir }) {
  const ok = steps.every((s) => s.ok) && !problems.length;
  console.log(`${ok ? '✓' : '✗'} ${journey} at ${widthLabel(width)}  (${dir})`);
  for (const s of steps) {
    console.log(`    ${s.ok ? '✓' : '✗'} ${s.title}`);
    if (!s.ok) console.log(s.error.replace(/^/gm, '        '));
  }
  for (const p of problems) console.log(`    ✗ ${p}`);
}

const failed = report.filter((r) => r.problems.length);
const failedJourneys = journeyResults.filter((j) => j.problems.length || j.steps.some((s) => !s.ok));
if (asJson) {
  console.log(
    JSON.stringify(
      { ok: !failed.length && !failedJourneys.length, results: report, journeys: journeyResults },
      null,
      2,
    ),
  );
} else {
  for (const r of report) {
    console.log(`${r.problems.length ? '✗' : '✓'} ${r.route} — ${r.check}${r.screenshot ? `  (${r.screenshot})` : ''}`);
    for (const p of r.problems) console.log(`    ${p}`);
  }
  const failures = failed.length + failedJourneys.length;
  console.log(failures ? `\n${failures} check(s) failed.` : '\nAll checks passed.');
}
process.exitCode = failed.length || failedJourneys.length ? 1 : 0;
