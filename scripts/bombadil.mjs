#!/usr/bin/env node
/**
 * Explore a feature with Bombadil (property-based testing for web UIs:
 * https://github.com/antithesishq/bombadil) against a scratch Redis and a dev
 * server of its own, the same setup as the journeys.
 *
 *   npm run bombadil -- blunder-watch                       (2 minutes, stops at the first violation)
 *   npm run bombadil -- blunder-watch --time-limit 10m
 *   npm run bombadil -- blunder-watch --headed              (watch it)
 *   npm run bombadil -- blunder-watch --headed --no-scroll  (demo mode: disable Bombadil scroll actions)
 *
 * The specification is tests/bombadil/<feature>.ts; the data comes from the
 * feature's journey module (its `seed` export). The trace is written to
 * $TMPDIR/bombadil/<feature>.bin; open it with
 *   npx bombadil browser inspect <trace>
 *
 * Exit code: 0 no violation, 2 a property was violated, 1 anything else.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { startDevServer, stopDevServer } from './lib/dev-server.mjs';
import { loadFeature, warmUp } from './lib/journeys.mjs';
import { readCaptureConfig } from './lib/pr-screenshots.mjs';
import { startScratchRedis, stopScratchRedis } from './lib/scratch-redis.mjs';

const argv = process.argv.slice(2);
const VALUE_FLAGS = new Set(['--time-limit', '--local', '--out', '--width', '--height']);
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};

const root = path.resolve(import.meta.dirname, '..');
const name = argv.find((a, i) => !a.startsWith('--') && !VALUE_FLAGS.has(argv[i - 1]));
if (!name) {
  console.error(
    'Usage: npm run bombadil -- <feature> [--time-limit 2m] [--headed] [--no-scroll] [--width 1280] [--height 900] [--out <dir>]',
  );
  process.exit(1);
}
const noScroll = argv.includes('--no-scroll');
const specification = path.join(root, 'tests', 'bombadil', `${name}.ts`);
if (!fs.existsSync(specification)) {
  console.error(`No specification at ${path.relative(root, specification)}.`);
  process.exit(1);
}

/**
 * Wrap a specification for demo mode (`--no-scroll`):
 *  - drops ScrollUp and ScrollDown from every exported ActionGenerator so
 *    Bombadil never randomly scrolls around the page while demoing `--headed`
 *  - disables browser scroll restoration and `scrollIntoView` jumps (e.g.,
 *    clicking "View Leaderboard" mid-demo) so the viewport stays on the feature
 *  - once per page load (tracked on `window`), frames the first `<main>`
 *    controls into view if they start below the fold, and never re-scrolls later
 */
function writeNoScrollSpec(specPath, dir) {
  const source = fs.readFileSync(specPath, 'utf-8');
  const names = new Set();
  for (const m of source.matchAll(/^\s*export\s+(?:const|let|var|function)\s+(\w+)/gm)) names.add(m[1]);
  for (const m of source.matchAll(/^\s*export\s*\{([^}]+)\}/gm)) {
    for (const part of m[1].split(',')) {
      const alias = part
        .trim()
        .split(/\s+as\s+/)
        .at(-1)
        ?.trim();
      if (alias && /^\w+$/.test(alias)) names.add(alias);
    }
  }
  const importPath = JSON.stringify(specPath);
  const lines = [
    `import * as spec from ${importPath};`,
    `import { ActionGenerator, isAction } from '@antithesishq/bombadil/actions';`,
    `import { actions, extract, registerCustomAction } from '@antithesishq/bombadil/browser';`,
    `const initialFrameY = extract((state) => {`,
    `  const w = state.window as Window & { __bombadilFramed?: boolean; __bombadilNoScrollInstalled?: boolean };`,
    `  if (!w.__bombadilNoScrollInstalled) {`,
    `    w.__bombadilNoScrollInstalled = true;`,
    `    try { w.history.scrollRestoration = 'manual'; } catch {}`,
    `    try { (w as unknown as { Element: typeof Element }).Element.prototype.scrollIntoView = () => {}; } catch {}`,
    `  }`,
    `  if (w.__bombadilFramed) return null;`,
    `  const vh = state.window.innerHeight;`,
    `  const rootEl = state.document.querySelector('main article') ?? state.document.querySelector('main');`,
    `  const buttons = Array.from(rootEl?.querySelectorAll('button') ?? [])`,
    `    .map((el) => el.getBoundingClientRect())`,
    `    .filter((r) => r.width > 0 && r.height > 0);`,
    `  const primary = buttons.at(-1);`,
    `  if (!primary) return null;`,
    `  if (primary.top >= 0 && primary.bottom <= vh) {`,
    `    w.__bombadilFramed = true;`,
    `    return null;`,
    `  }`,
    `  return Math.max(0, Math.ceil(state.window.scrollY + primary.bottom - vh + 24));`,
    `});`,
    `const frameMainControls = registerCustomAction('frameMainControls', async (_doc, win, y: number) => {`,
    `  (win as Window & { __bombadilFramed?: boolean }).__bombadilFramed = true;`,
    `  win.scrollTo(0, y);`,
    `});`,
    `export const frameMainOnce = actions(() =>`,
    `  initialFrameY.current !== null ? [frameMainControls(initialFrameY.current)] : [],`,
    `);`,
    `const dropScroll = <T>(v: T): T =>`,
    `  v instanceof ActionGenerator`,
    `    ? (v`,
    `        .filter((a) => !isAction(a, 'ScrollUp') && !isAction(a, 'ScrollDown'))`,
    `        .when(() => initialFrameY.current === null) as T)`,
    `    : v;`,
    ...[...names].map((n) => `export const ${n} = dropScroll(spec.${n});`),
  ];
  const wrapper = path.join(dir, `${name}.no-scroll.ts`);
  fs.writeFileSync(wrapper, `${lines.join('\n')}\n`);
  return wrapper;
}

const feature = await loadFeature(root, name);
const journeyModule = await import(pathToFileURL(path.join(root, 'scripts', 'journeys', `${name}.mjs`)).href);
const origin = flag('local', 'http://localhost:5199');
const out = flag('out', path.join(os.tmpdir(), 'bombadil'));
fs.mkdirSync(out, { recursive: true });
const trace = path.join(out, `${name}.bin`);

/** Ubuntu 23.10 and later refuse Chrome the user namespaces its sandbox needs. The page tested is our own dev server. */
const userNamespaces = '/proc/sys/kernel/apparmor_restrict_unprivileged_userns';
const noSandbox = fs.existsSync(userNamespaces) && fs.readFileSync(userNamespaces, 'utf-8').trim() === '1';

let redis = null;
let server = null;
let tempSpec = null;
const cleanup = () => {
  stopDevServer(server);
  stopScratchRedis(redis);
  if (tempSpec) fs.rmSync(tempSpec, { force: true });
  server = redis = tempSpec = null;
};
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    cleanup();
    process.exit(1);
  });

let code = 1;
try {
  redis = await startScratchRedis({ onSpawn: (child) => (redis = { process: child }) });
  await journeyModule.seed?.(redis.client);
  const env = {
    ...process.env,
    REDIS_URL: redis.url,
    // Two dev servers re-bundling into one cache load React twice, so runs side by side each need their own.
    JOURNEY_VITE_CACHE: `node_modules/.vite-bombadil-${new URL(origin).port}`,
  };
  delete env.REDIS_TLS_URL;
  server = await startDevServer({
    root,
    origin,
    command: readCaptureConfig(root).startCommand,
    env,
    onSpawn: (child) => (server = child),
  });

  // Let Vite finish optimizing dependencies first, or its reload mid-run looks like a bug.
  const browser = await chromium.launch();
  await warmUp(browser, origin, feature);
  await browser.close();

  const specFile = noScroll ? (tempSpec = writeNoScrollSpec(specification, out)) : specification;

  const args = [
    'browser',
    'test',
    '--exit-on-violation',
    '--time-limit',
    flag('time-limit', '2m'),
    '--width',
    flag('width', '1280'),
    '--height',
    flag('height', '900'),
    // Coverage instrumentation of script files only: rewriting inline scripts
    // (the gtag snippet) changes what React hydrates and reads as a mismatch.
    '--instrument-javascript',
    'files',
    // Stay on the feature: the navbar and footer lead elsewhere.
    '--allow-url',
    `${origin}${feature.route}*`,
    '--output-path',
    trace,
    '--output-path-overwrite',
    ...(argv.includes('--headed') ? [] : ['--headless']),
    ...(noSandbox ? ['--no-sandbox'] : []),
    `${origin}${feature.route}`,
    specFile,
  ];
  console.log(`bombadil ${args.join(' ')}`);
  // Bombadil drives the Chromium that Playwright already installed.
  const bombadil = spawn(path.join(root, 'node_modules', '.bin', 'bombadil'), args, {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, CHROME: chromium.executablePath() },
  });
  code = await new Promise((resolve) => bombadil.on('exit', (c) => resolve(c ?? 1)));
  console.log(`\nTrace: ${trace}\nInspect: npx bombadil browser inspect ${trace}`);
} catch (error) {
  console.error(error);
} finally {
  cleanup();
}
process.exit(code);
