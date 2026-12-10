#!/usr/bin/env node
/**
 * Explore a feature with Bombadil (property-based testing for web UIs:
 * https://github.com/antithesishq/bombadil) against a scratch Redis and a dev
 * server of its own, the same setup as the journeys.
 *
 *   npm run bombadil -- blunder-watch                       (2 minutes, stops at the first violation)
 *   npm run bombadil -- blunder-watch --time-limit 10m
 *   npm run bombadil -- blunder-watch --headed              (watch it)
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
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};

const root = path.resolve(import.meta.dirname, '..');
const name = argv.find((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
if (!name) {
  console.error('Usage: npm run bombadil -- <feature> [--time-limit 2m] [--headed] [--out <dir>]');
  process.exit(1);
}
const specification = path.join(root, 'tests', 'bombadil', `${name}.ts`);
if (!fs.existsSync(specification)) {
  console.error(`No specification at ${path.relative(root, specification)}.`);
  process.exit(1);
}

const feature = await loadFeature(root, name);
const journeyModule = await import(pathToFileURL(path.join(root, 'scripts', 'journeys', `${name}.mjs`)).href);
const origin = flag('local', 'http://localhost:5199');
const out = flag('out', path.join(os.tmpdir(), 'bombadil'));
fs.mkdirSync(out, { recursive: true });
const trace = path.join(out, `${name}.bin`);

let redis = null;
let server = null;
const cleanup = () => {
  stopDevServer(server);
  stopScratchRedis(redis);
  server = redis = null;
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
  const env = { ...process.env, REDIS_URL: redis.url };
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

  const args = [
    'browser',
    'test',
    '--exit-on-violation',
    '--time-limit',
    flag('time-limit', '2m'),
    '--width',
    '1280',
    '--height',
    '900',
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
    `${origin}${feature.route}`,
    specification,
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
