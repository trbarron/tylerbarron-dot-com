#!/usr/bin/env node
/**
 * Run pages of this checkout in a real browser and report what went wrong:
 * uncaught errors, console errors, failed same-origin requests, horizontal
 * overflow at phone width, and the server-rendered HTML a crawler gets.
 * Saves a screenshot per page and width for a person (or agent) to look at.
 *
 *   npm run verify -- --route /pizza-rating
 *   npm run verify -- --route / --route /writing --widths 1280,390
 *   npm run verify -- --route /chesser-guesser --click "text=Start" --wait "[data-board]"
 *   npm run verify -- --route /blunder-watch --env-file ../other/.env   (pages that read Redis)
 *
 * Exit code 1 when any check fails. Routes and what each page does: docs/feature-map.md.
 *
 * Options
 *   --route <path>        page to check (repeatable; default /)
 *   --widths <list>       viewport widths (default from pr-screenshots.config.json: 1280,390)
 *   --click <selector>    click after load, in order (repeatable); errors after clicking count too
 *   --wait <selector>     wait for this to be visible before checking (default: config readySelector)
 *   --local <url>         dev server origin (default: config localUrl)
 *   --reuse-server        use a server already answering at --local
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
import { readCaptureConfig, captureWidths, widthLabel, readyForCapture } from './lib/pr-screenshots.mjs';

const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const flags = (name) => argv.flatMap((a, i) => (a === `--${name}` ? [argv[i + 1]] : []));

const root = path.resolve(import.meta.dirname, '..');
const config = readCaptureConfig(root);
const routes = flags('route').length ? flags('route') : ['/'];
const widths = captureWidths(flag('widths', config.widths ?? [1280, 390]));
const clicks = flags('click');
const waitFor = flag('wait', config.readySelector);
const local = flag('local', config.localUrl).replace(/\/$/, '');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: root }).toString().trim().replace(/\//g, '-');
const out = flag('out', path.join(os.tmpdir(), 'verify-page', branch));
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

// Noise from the dev toolchain, not the page.
const IGNORED_CONSOLE = [/\[vite\]/i, /React DevTools/i, /Download the React DevTools/i];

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
  const problems = [];
  page.on('pageerror', (error) => problems.push(`uncaught: ${error.message}`));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (!IGNORED_CONSOLE.some((re) => re.test(text))) problems.push(`console.error: ${text.slice(0, 300)}`);
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.origin === local && response.status() >= 400) problems.push(`HTTP ${response.status()} ${url.pathname}`);
  });
  page.on('requestfailed', (request) => {
    const url = new URL(request.url());
    const reason = request.failure()?.errorText ?? '';
    if (url.origin === local && !/ERR_ABORTED/.test(reason)) problems.push(`request failed: ${url.pathname} ${reason}`);
  });

  const response = await page.goto(local + route, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  if (!response?.ok()) problems.push(`page returned HTTP ${response?.status() ?? 'unknown'}`);
  // Let client-side requests (leaderboards, data files) finish so their failures are seen.
  const settle = () => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
  try {
    // Wait for the client code to load and hydrate before readyForCapture
    // touches the DOM (it sets images to eager loading); changing attributes
    // first shows up as a hydration mismatch that isn't the page's fault.
    await page.waitForLoadState('load');
    await settle();
    await readyForCapture(page, waitFor);
    for (const selector of clicks) {
      await page.locator(selector).first().click({ timeout: 10_000 });
      await readyForCapture(page);
      await settle();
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

let server = null;
let browser = null;
const cleanup = async () => {
  const [b, s] = [browser, server];
  browser = server = null;
  await b?.close().catch(() => {});
  stopDevServer(s);
};
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    void cleanup().finally(() => process.exit(1));
  });

const report = [];
try {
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
  fs.mkdirSync(out, { recursive: true });
  browser = await chromium.launch();
  for (const route of routes) {
    report.push({ route, check: 'server render', problems: await checkServerRender(route) });
    for (const width of widths) {
      const { problems, screenshot } = await checkInBrowser(browser, route, width);
      report.push({ route, check: `browser ${widthLabel(width)}`, problems, screenshot });
    }
  }
} finally {
  await cleanup();
}

const failed = report.filter((r) => r.problems.length);
if (asJson) {
  console.log(JSON.stringify({ ok: !failed.length, results: report }, null, 2));
} else {
  for (const r of report) {
    console.log(`${r.problems.length ? '✗' : '✓'} ${r.route} — ${r.check}${r.screenshot ? `  (${r.screenshot})` : ''}`);
    for (const p of r.problems) console.log(`    ${p}`);
  }
  console.log(failed.length ? `\n${failed.length} check(s) failed.` : '\nAll checks passed.');
}
process.exitCode = failed.length ? 1 : 0;
