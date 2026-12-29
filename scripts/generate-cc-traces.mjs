#!/usr/bin/env node
/**
 * Lint and exhaustively check the Collaborative Checkmate Wunderspec protocol,
 * then generate deterministic ITF conformance traces for Vitest to replay
 * against real `game.server.ts` + Redis.
 *
 *   node scripts/generate-cc-traces.mjs           # check spec + regenerate traces
 *   node scripts/generate-cc-traces.mjs --check   # check spec + fail if committed traces are stale
 *
 * Requires `uv` on PATH (`uvx wunderspec`).
 */

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const spec = path.join(root, 'tests', 'specs', 'collaborative_checkmate.py');
const outPath = path.join(root, 'tests', 'specs', 'collaborative_checkmate.itf.ndjson');
const checkOnly = process.argv.includes('--check');

const RUNS = [
  { property: 'reached_finished', findings: 15, seed: 42 },
  { property: 'two_workers_raced_start', findings: 5, seed: 101 },
  { property: 'two_workers_computing', findings: 5, seed: 202 },
  { property: 'cross_turn_stale', findings: 5, seed: 303 },
];

// Four players, and two against Maia. Traces of the latter are marked `maia`.
const INSTANCES = ['fixed_2_workers', 'maia_2_workers'];

// Pin Wunderspec so deterministic ITF trace generation stays stable across CI runs.
const WUNDERSPEC = 'wunderspec==0.141.1';
const env = { ...process.env, PYTHONHASHSEED: '0', PYTHONDONTWRITEBYTECODE: '1' };

const uvx = (args) =>
  execFileSync('uvx', ['--from', WUNDERSPEC, 'wunderspec', ...args], {
    cwd: root,
    stdio: 'inherit',
    env,
  });

/** Sort #set and #map entries so traces are byte-identical across Python runs and OSes. */
function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    if ('#set' in value && Array.isArray(value['#set'])) {
      return {
        '#set': value['#set'].map(canonicalize).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      };
    }
    if ('#map' in value && Array.isArray(value['#map'])) {
      return {
        '#map': value['#map']
          .map(([k, v]) => [canonicalize(k), canonicalize(v)])
          .sort((a, b) => JSON.stringify(a[0]).localeCompare(JSON.stringify(b[0]))),
      };
    }
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, canonicalize(v)]));
  }
  return value;
}

console.log('1/3 Linting Wunderspec module...');
uvx(['lint', spec]);

for (const instance of INSTANCES) {
  console.log(`\n2/3 Exhaustively checking ${instance} against all_safe...`);
  uvx(['check', spec, '--instance', instance, '--property', 'all_safe', '--no-progress', '--no-color']);
}

console.log('\n3/3 Generating deterministic ITF conformance traces...');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-itf-'));
try {
  const chunks = [];
  const runs = INSTANCES.flatMap((instance) => RUNS.map((run) => ({ instance, ...run })));
  for (const { instance, property, findings, seed } of runs) {
    const tmpFile = path.join(tmpDir, `${instance}-${property}.ndjson`);
    const res = spawnSync(
      'uvx',
      [
        '--from',
        WUNDERSPEC,
        'wunderspec',
        'run',
        spec,
        '--instance',
        instance,
        '--property',
        property,
        '--max-findings',
        String(findings),
        '--max-steps',
        '30',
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
      throw new Error(`wunderspec run failed for ${property} (exit ${res.status}):\n${res.stdout}\n${res.stderr}`);
    }
    const content = fs.existsSync(tmpFile) ? fs.readFileSync(tmpFile, 'utf-8').trim() : '';
    const lines = content ? content.split('\n') : [];
    if (lines.length !== findings) {
      throw new Error(`Expected ${findings} traces for @example ${property}, got ${lines.length}`);
    }
    for (const line of lines) {
      const parsed = JSON.parse(line);
      delete parsed['#meta'];
      if (instance === 'maia_2_workers') parsed.maia = true;
      chunks.push(JSON.stringify(canonicalize(parsed)));
    }
  }
  const generated = `${chunks.join('\n')}\n`;

  if (checkOnly) {
    const existing = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf-8') : '';
    if (existing !== generated) {
      console.error(
        `Committed traces in ${path.relative(root, outPath)} are out of date. Run: node scripts/generate-cc-traces.mjs`,
      );
      process.exit(1);
    }
    console.log(`✓ ${chunks.length} ITF traces in ${path.relative(root, outPath)} are up to date.`);
  } else {
    fs.writeFileSync(outPath, generated);
    console.log(`✓ Wrote ${chunks.length} ITF traces to ${path.relative(root, outPath)}.`);
  }
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
