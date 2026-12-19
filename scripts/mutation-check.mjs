#!/usr/bin/env node
/**
 * Show that a check can fail: break the code on purpose, one bug at a time,
 * and require the check to catch every break. A check that has never been
 * seen failing proves nothing.
 *
 *   npm run test:mutations                       (every mutation file in tests/mutations/)
 *   node scripts/mutation-check.mjs tests/mutations/collaborativeCheckmate.mjs
 *   node scripts/mutation-check.mjs <file> --only join-twice
 *
 * A mutation file's default export:
 *   {
 *     check: 'tests/utils/someModel.test.ts',   // the vitest file that must fail on each mutation,
 *                                               // or { command: [...], caughtExitCodes: [2] } for another checker
 *     covers: { file: 'app/…/rules.ts', functions: [...], notCovered: [...] },
 *     syncedAt: '<commit>',                    // or '<commit>:<old path>' after moving the covered file
 *     mutations: [{ name, promise, file?, from, to }],   // `from` must occur exactly once
 *   }
 *
 * Runs in a temporary git worktree of HEAD plus your uncommitted changes to
 * tracked files, so your checkout is never modified. Exit 1 if a mutation
 * survives (the check passed with the bug in), a mutation no longer applies,
 * or the check fails before any mutation.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const argv = process.argv.slice(2);
const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : null;
const fastOnly = argv.includes('--fast');
const specs = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--only');
const mutationDir = path.join(root, 'tests', 'mutations');
const files = specs.length
  ? specs.map((f) => path.resolve(f))
  : fs
      .readdirSync(mutationDir)
      .filter((f) => f.endsWith('.mjs'))
      .map((f) => path.join(mutationDir, f));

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
function runCheck(check) {
  const report = path.join(worktree, 'mutation-result.json');
  const vitest = typeof check === 'string';
  if (vitest) fs.rmSync(report, { force: true });
  const [cmd, ...args] = vitest
    ? ['npx', 'vitest', 'run', check, '--reporter=json', '--outputFile', report]
    : check.command;
  const result = spawnSync(cmd, args, {
    cwd: worktree,
    encoding: 'utf-8',
    env: { ...process.env, CI: '1' },
    maxBuffer: 64 * 1024 * 1024,
  });
  let output = `${result.stdout}\n${result.stderr}`;
  let caught = false;
  if (vitest && result.status === 1 && fs.existsSync(report)) {
    // An import error or a dead worker can exit 1 without exercising the model.
    const { testResults } = JSON.parse(fs.readFileSync(report, 'utf8'));
    const failed = testResults.flatMap((suite) => suite.assertionResults).filter((test) => test.status === 'failed');
    caught = failed.length > 0;
    output += failed.flatMap((test) => test.failureMessages).join('\n') || JSON.stringify(testResults);
  } else if (!vitest) {
    caught = check.caughtExitCodes.includes(result.status);
  }
  return { passed: result.status === 0, caught, status: result.status, output };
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
try {
  git(['worktree', 'add', '--detach', '--quiet', worktree, 'HEAD']);
  created = true;
  const diff = execFileSync('git', ['diff', 'HEAD', '--binary'], { cwd: root });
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
    const spec = (await import(pathToFileURL(file).href)).default;
    if (fastOnly && typeof spec.check !== 'string') continue;
    console.log(`\n${path.relative(root, file)}: ${checkName(spec.check)}`);
    const { file: covered, functions = [], notCovered = [] } = spec.covers ?? {};
    if (covered) {
      console.log(`  covers ${covered}: ${functions.join(', ')}`);
      if (notCovered.length) console.log(`  not covered: ${notCovered.join(', ')}`);
      if (spec.syncedAt) {
        const reviewed = spec.syncedAt.includes(':') ? spec.syncedAt : `${spec.syncedAt}:${covered}`;
        try {
          if (git(['rev-parse', reviewed]) !== git(['hash-object', covered]))
            console.log(
              `  ! ${covered} changed since ${spec.syncedAt}: review the check and the mutations, then update syncedAt`,
            );
        } catch {
          console.log(`  ! ${covered} has no committed revision at ${spec.syncedAt} yet`);
        }
      }
    }

    const baseline = runCheck(spec.check);
    if (!baseline.passed) {
      console.log(`  ✗ the check fails with no mutation applied; fix that first\n${baseline.output.slice(-2000)}`);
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
        const { passed, caught, status, output } = runCheck(spec.check);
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
  }
} finally {
  cleanup();
}

console.log(failures ? `\n${failures} problem(s).` : '\nEvery mutation was caught.');
process.exitCode = failures ? 1 : 0;
