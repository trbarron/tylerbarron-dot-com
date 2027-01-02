#!/usr/bin/env node
/**
 * Show that a check can fail: break the code on purpose, one bug at a time,
 * and require the check to catch every break. A check that has never been
 * seen failing proves nothing.
 *
 *   npm run test:mutations                       (every mutation file in tests/mutations/)
 *   node scripts/mutation-check.mjs tests/mutations/collaborative-checkmate.mjs
 *   node scripts/mutation-check.mjs <file> --only join-twice
 *   node scripts/mutation-check.mjs <file> --sync        (every mutation caught: record the code as reviewed)
 *   npm run test:mutations:fast                  (skip the Bombadil ones, which take minutes per mutation)
 *
 * A mutation file's default export:
 *   {
 *     check: 'tests/utils/some-model.test.ts',   // the vitest file that must fail on each mutation,
 *                                               // or { command: [...], caughtExitCodes: [2] } for another checker
 *     covers: { file: 'app/…/rules.ts', functions: [...], notCovered: [...] },
 *     reviewed: { 'app/…/rules.ts': '<hash>' }, // the covered files as last reviewed; --sync writes it.
 *                                               // Vitest checks only: tests/scripts/mutation-specs.test.ts
 *                                               // fails when one has changed since.
 *     needsRedis: true,                         // the check skips without TEST_REDIS_URL, so demand it
 *     mutations: [{ name, promise, file?, from, to }],   // `from` must occur exactly once
 *   }
 *
 * Runs in a temporary git worktree of HEAD plus your uncommitted changes to
 * files, so your checkout is never modified (but for --sync). Exit 1 if a
 * mutation survives (the check passed with the bug in), a mutation no longer
 * applies, or the check fails or skips tests before any mutation.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { changedSinceReview, isFast, listSpecs, loadSpec, withReviewed } from './lib/mutation-specs.mjs';

const root = path.resolve(import.meta.dirname, '..');
const argv = process.argv.slice(2);
const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : null;
const fastOnly = argv.includes('--fast');
const sync = argv.includes('--sync');
if (sync && only) throw new Error('--sync needs every mutation to run; drop --only.');
const specs = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--only');
const files = specs.length ? specs.map((f) => path.relative(root, path.resolve(f))) : listSpecs(root);

const git = (args, cwd = root) =>
  execFileSync('git', args, { cwd, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const worktree = fs.mkdtempSync(path.join(os.tmpdir(), 'mutation-check-'));
let created = false;
const cleanup = () => {
  if (!created) return;
  created = false;
  try {
    git(['worktree', 'remove', '--force', worktree]);
  } catch {
    fs.rmSync(worktree, { recursive: true, force: true });
  }
};
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    cleanup();
    process.exit(1);
  });

/**
 * Run the check in the worktree: a vitest file, or { command, caughtExitCodes }
 * for any other checker (only those exit codes count as caught; any other
 * failure is an error, not a catch). Returns whether it passed, and its output.
 */
function runCheck(check, { mutated = false } = {}) {
  const report = path.join(worktree, 'mutation-result.json');
  const vitest = typeof check === 'string';
  if (vitest) fs.rmSync(report, { force: true });
  const [cmd, ...args] = vitest
    ? [
        'npx',
        ...['vitest', 'run', check, '--reporter=json', '--outputFile', report],
        // One failure catches a mutation; without this, one that hangs every test waits for them all.
        // Run files sequentially when bailing: Vitest's JSON reporter can race with parallel workers
        // on --bail=1 and flush before the failing assertion is recorded.
        ...(mutated ? ['--bail=1', '--no-file-parallelism'] : []),
      ]
    : check.command;
  const result = spawnSync(cmd, args, {
    cwd: worktree,
    encoding: 'utf-8',
    env: { ...process.env, CI: '1' },
    maxBuffer: 64 * 1024 * 1024,
  });
  let output = `${result.stdout}\n${result.stderr}`;
  let caught = false;
  let skipped = 0;
  if (vitest && result.status === 0) skipped = JSON.parse(fs.readFileSync(report, 'utf8')).numPendingTests;
  if (vitest && result.status === 1 && fs.existsSync(report)) {
    // An import error or a dead worker can exit 1 without exercising the model.
    const { testResults } = JSON.parse(fs.readFileSync(report, 'utf8'));
    const failed = testResults.flatMap((suite) => suite.assertionResults).filter((test) => test.status === 'failed');
    caught = failed.length > 0;
    output += failed.flatMap((test) => test.failureMessages).join('\n') || JSON.stringify(testResults);
  } else if (!vitest) {
    caught = check.caughtExitCodes.includes(result.status);
  }
  return { passed: result.status === 0, skipped, caught, status: result.status, output };
}

const checkName = (check) => (typeof check === 'string' ? check : check.command.join(' '));

/** The first assertion message in a failing run, to show what caught the mutation. */
const caughtBy = (output) =>
  output
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b\[[0-9;]*m/g, '')
    .split('\n')
    .map((l) => l.trim())
    .find(
      (l) =>
        /^(AssertionError|Error|Property failed|expect\()/.test(l) || /^Expected/.test(l) || / was violated:$/.test(l),
    ) ?? 'failed';

let failures = 0;
/** Mutation files whose every mutation was caught. */
const clean = [];
try {
  git(['worktree', 'add', '--detach', '--quiet', worktree, 'HEAD']);
  created = true;
  const diff = execFileSync('git', ['diff', 'HEAD', '--binary'], { cwd: root, maxBuffer: 256 * 1024 * 1024 });
  if (diff.length) execFileSync('git', ['apply', '--whitespace=nowarn'], { cwd: worktree, input: diff });
  // Copy untracked (non-ignored) files so new tests, contracts and mutations run before commit.
  const untracked = git(['ls-files', '--others', '--exclude-standard']);
  for (const rel of untracked ? untracked.split('\n') : []) {
    const src = path.join(root, rel);
    if (!fs.existsSync(src) || fs.statSync(src).isDirectory()) continue;
    const dst = path.join(worktree, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(worktree, 'node_modules'), 'dir');

  for (const file of files) {
    const spec = await loadSpec(root, file);
    if (fastOnly && !isFast(spec)) continue;
    const before = failures;
    console.log(`\n${file}: ${checkName(spec.check)}`);
    const { file: covered, functions = [], notCovered = [] } = spec.covers;
    console.log(`  covers ${covered}: ${functions.join(', ')}`);
    if (notCovered.length) console.log(`  not covered: ${notCovered.join(', ')}`);
    if (isFast(spec))
      for (const changed of changedSinceReview(root, spec))
        console.log(
          `  ! ${changed} changed: does the check need a new property or mutation? Then record it with --sync`,
        );
    if (spec.needsRedis && !process.env.TEST_REDIS_URL) {
      console.log('  ✗ needs TEST_REDIS_URL, a disposable local Redis');
      failures++;
      continue;
    }

    const baseline = runCheck(spec.check);
    if (!baseline.passed) {
      console.log(`  ✗ the check fails with no mutation applied; fix that first\n${baseline.output.slice(-2000)}`);
      failures++;
      continue;
    }
    // A skipped test passes whatever the code does, so it can't catch anything.
    if (baseline.skipped) {
      console.log(`  ✗ the check skipped ${baseline.skipped} test(s)`);
      failures++;
      continue;
    }

    for (const m of spec.mutations.filter((x) => !only || x.name === only)) {
      const target = path.join(worktree, m.file ?? covered);
      const original = fs.readFileSync(target, 'utf-8');
      const count = original.split(m.from).length - 1;
      if (count !== 1) {
        console.log(`  ✗ ${m.name}: its text occurs ${count} times in ${m.file ?? covered}; update the mutation`);
        failures++;
        continue;
      }
      fs.writeFileSync(target, original.replace(m.from, m.to));
      try {
        const { passed, caught, status, output } = runCheck(spec.check, { mutated: true });
        if (passed) {
          console.log(`  ✗ ${m.name} SURVIVED: the check passes when "${m.promise}" is broken`);
          failures++;
        } else if (!caught) {
          console.log(
            `  ✗ ${m.name}: the check errored (exit ${status}) instead of catching it\n${output.slice(-1500)}`,
          );
          failures++;
        } else {
          console.log(`  ✓ ${m.name}: caught (${caughtBy(output).slice(0, 120)})`);
        }
      } finally {
        fs.writeFileSync(target, original);
      }
    }
    if (failures === before) clean.push(file);
  }
} finally {
  cleanup();
}

if (sync)
  for (const file of clean) {
    const spec = await loadSpec(root, file);
    if (!isFast(spec)) continue;
    const target = path.join(root, file);
    fs.writeFileSync(target, withReviewed(root, spec, fs.readFileSync(target, 'utf-8')));
    console.log(`\nRecorded the reviewed code in ${file}.`);
  }

console.log(failures ? `\n${failures} problem(s).` : '\nEvery mutation was caught.');
process.exitCode = failures ? 1 : 0;
