#!/usr/bin/env node
/**
 * Lint and exhaustively check every Wunderspec protocol manifest in `tests/specs/*.spec.mjs`,
 * verify or regenerate its deterministic ITF conformance traces, and (with `--sync`) run
 * its conformance suite before recording the modeled files' fingerprints as reviewed.
 *
 *   npm run check:specs                                                  # check all specs, traces, and drift
 *   npm run sync:specs                                                   # regenerate traces, run conformance, stamp reviewed
 *   npm run sync:specs -- tests/specs/collaborative_checkmate.spec.mjs   # sync one spec
 *
 * Requires `uv` on PATH (`uvx wunderspec`). `--sync` also runs each spec's conformance
 * suite (which needs `TEST_REDIS_URL`; `npm run sync:specs` starts a throwaway Redis).
 */

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  WUNDERSPEC_VERSION,
  canonicalizeItf,
  changedSinceReview,
  listProtocolSpecs,
  loadProtocolSpec,
  specInstances,
  withReviewed,
} from './lib/protocol-specs.mjs';

const root = path.resolve(import.meta.dirname, '..');
const argv = process.argv.slice(2);
const sync = argv.includes('--sync');
const checkOnly = !sync;
const requested = argv.filter((a) => !a.startsWith('--'));
const files = requested.length ? requested.map((f) => path.relative(root, path.resolve(f))) : listProtocolSpecs(root);

if (files.length === 0) {
  console.error('No protocol spec manifests (*.spec.mjs) found.');
  process.exit(1);
}

const env = { ...process.env, PYTHONHASHSEED: '0', PYTHONDONTWRITEBYTECODE: '1' };

const uvx = (args) =>
  execFileSync('uvx', ['--from', WUNDERSPEC_VERSION, 'wunderspec', ...args], {
    cwd: root,
    stdio: 'inherit',
    env,
  });

function generateTraces(spec) {
  const specPath = path.join(root, spec.spec);
  const instances = specInstances(spec);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wunderspec-itf-'));
  try {
    const chunks = [];
    for (const { name: instance, tag } of instances) {
      for (const { property, findings, seed, maxSteps } of spec.runs) {
        const tmpFile = path.join(tmpDir, `${instance}-${property}.ndjson`);
        const res = spawnSync(
          'uvx',
          [
            '--from',
            WUNDERSPEC_VERSION,
            'wunderspec',
            'run',
            specPath,
            '--instance',
            instance,
            '--property',
            property,
            '--max-findings',
            String(findings),
            '--max-steps',
            String(maxSteps ?? spec.maxSteps),
            '--seed',
            String(seed),
            '--out-itf',
            tmpFile,
            '--no-progress',
            '--no-color',
            '--no-print-trace',
          ],
          { cwd: root, encoding: 'utf-8', env },
        );
        // Wunderspec exits 2 when an @example witness is found (0 = none found).
        if (res.status !== 2 && res.status !== 0) {
          throw new Error(
            `wunderspec run failed for ${instance}/${property} (exit ${res.status}):\n${res.stdout}\n${res.stderr}`,
          );
        }
        const content = fs.existsSync(tmpFile) ? fs.readFileSync(tmpFile, 'utf-8').trim() : '';
        const lines = content ? content.split('\n') : [];
        if (lines.length !== findings) {
          throw new Error(`Expected ${findings} traces for @example ${instance}/${property}, got ${lines.length}`);
        }
        for (const line of lines) {
          const parsed = JSON.parse(line);
          delete parsed['#meta'];
          if (tag) Object.assign(parsed, tag);
          chunks.push(JSON.stringify(canonicalizeItf(parsed)));
        }
      }
    }
    return { count: chunks.length, content: `${chunks.join('\n')}\n` };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function runConformance(spec) {
  if (spec.needsRedis !== false && !process.env.TEST_REDIS_URL) {
    throw new Error('Conformance check needs TEST_REDIS_URL. Run via: npm run sync:specs');
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wunderspec-vitest-'));
  const report = path.join(tmpDir, 'result.json');
  try {
    const res = spawnSync(
      'npx',
      ['vitest', 'run', spec.conformance, '--reporter=default', '--reporter=json', `--outputFile.json=${report}`],
      { cwd: root, stdio: 'inherit', env: { ...process.env, CI: '1' } },
    );
    if (res.status !== 0) {
      throw new Error(`Conformance suite failed: ${spec.conformance} (exit ${res.status})`);
    }
    const parsed = JSON.parse(fs.readFileSync(report, 'utf-8'));
    if (parsed.numPendingTests > 0) {
      throw new Error(
        `Conformance suite skipped ${parsed.numPendingTests} test(s) (${spec.conformance}); refusing to stamp reviewed.`,
      );
    }
    if (parsed.numPassedTests === 0) {
      throw new Error(`Conformance suite ran 0 tests (${spec.conformance}); refusing to stamp reviewed.`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

let failures = 0;

for (const manifestFile of files) {
  const spec = await loadProtocolSpec(root, manifestFile);
  const specPath = path.join(root, spec.spec);
  const tracesPath = path.join(root, spec.traces);
  const totalSteps = sync ? 4 : 3;

  console.log(`\n=== ${manifestFile} (${spec.spec}) ===`);
  try {
    console.log(`1/${totalSteps} Linting Wunderspec module...`);
    uvx(['lint', specPath]);

    for (const { name: instance } of specInstances(spec)) {
      console.log(`\n2/${totalSteps} Exhaustively checking ${instance} against ${spec.property}...`);
      uvx(['check', specPath, '--instance', instance, '--property', spec.property, '--no-progress', '--no-color']);
    }

    console.log(`\n3/${totalSteps} Generating deterministic ITF conformance traces...`);
    const { count, content } = generateTraces(spec);

    if (checkOnly) {
      const existing = fs.existsSync(tracesPath) ? fs.readFileSync(tracesPath, 'utf-8') : '';
      if (existing !== content) {
        throw new Error(
          `Committed traces in ${spec.traces} are out of date. Run: npm run sync:specs -- ${manifestFile}`,
        );
      }
      console.log(`✓ ${count} ITF traces in ${spec.traces} are up to date.`);

      const drifted = changedSinceReview(root, spec);
      if (drifted.length > 0) {
        throw new Error(
          `Modeled file(s) changed since ${manifestFile} was last reviewed: ${drifted.join(', ')}.\n` +
            `Review ${spec.spec} for protocol changes, then run: npm run sync:specs -- ${manifestFile}`,
        );
      }
      console.log(`✓ All ${spec.models.length} modeled file(s) match reviewed fingerprints.`);
    } else {
      fs.writeFileSync(tracesPath, content);
      console.log(`✓ Wrote ${count} ITF traces to ${spec.traces}.`);

      console.log(`\n4/${totalSteps} Running conformance suite (${spec.conformance})...`);
      runConformance(spec);

      const fullManifest = path.join(root, manifestFile);
      const source = fs.readFileSync(fullManifest, 'utf-8');
      const updated = withReviewed(root, spec, source);
      if (updated !== source) {
        fs.writeFileSync(fullManifest, updated);
        console.log(`✓ Updated reviewed fingerprints in ${manifestFile}.`);
      } else {
        console.log(`✓ Reviewed fingerprints in ${manifestFile} are already current.`);
      }
    }
  } catch (err) {
    console.error(`✗ ${manifestFile}: ${err.message}`);
    failures++;
  }
}

if (failures > 0) process.exit(1);
