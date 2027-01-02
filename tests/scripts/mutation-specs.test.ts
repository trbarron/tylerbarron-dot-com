/**
 * The mutation files stay runnable and current. Running them is
 * `npm run test:mutations`; this only reads them, so it covers the slow
 * Bombadil ones on every change too.
 */

import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { formalByFiles } from '../../scripts/ci-gates.mjs';
import {
  changedSinceReview,
  coveredFiles,
  isFast,
  listSpecs,
  loadSpec,
  occurrences,
  withReviewed,
} from '../../scripts/lib/mutation-specs.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const files = listSpecs(root);

describe.each(files)('%s', (file) => {
  let spec: Awaited<ReturnType<typeof loadSpec>>;
  beforeAll(async () => {
    spec = await loadSpec(root, file);
  });

  it('changes text that occurs exactly once', () => {
    const wrong = spec.mutations.filter((m: object) => occurrences(root, spec, m) !== 1);
    expect(wrong.map((m: { name: string }) => m.name)).toEqual([]);
  });

  it('has unique mutation names', () => {
    const names = spec.mutations.map((m: { name: string }) => m.name);
    expect(new Set(names).size).toBe(names.length);
  });

  // The slow ones are rerun weekly instead (.github/workflows/weekly.yml).
  it('was reviewed against the code as it is now', () => {
    if (!isFast(spec)) return;
    expect(
      changedSinceReview(root, spec),
      `Does the check need a new property or mutation? Then: npm run test:mutations -- ${file} --sync`,
    ).toEqual([]);
  });

  it('runs in CI when its code, its check or itself changes', () => {
    if (!isFast(spec)) return;
    const checks = globSync(`${spec.check}*`, { cwd: root });
    expect(checks.length).toBeGreaterThan(0);
    for (const changed of [file, ...coveredFiles(spec), ...checks])
      expect(formalByFiles([changed]).run, changed).toBe(true);
  });
});

it('gives every Bombadil specification mutations it must catch', async () => {
  const specs = await Promise.all(files.map((file) => loadSpec(root, file)));
  const covered = specs.filter((spec) => !isFast(spec)).map((spec) => spec.check.command[2]);
  const features = globSync('tests/bombadil/*.ts', { cwd: root }).map((f) => path.basename(f, '.ts'));
  expect(features.filter((f) => f !== 'shared' && !covered.includes(f))).toEqual([]);
});

it('runs every Bombadil specification and its mutations weekly', async () => {
  const workflow = parse(readFileSync(path.join(root, '.github/workflows/weekly.yml'), 'utf8'));
  const weekly = workflow.jobs.bombadil.strategy.matrix.include;
  const slow = [];
  for (const file of files) {
    const spec = await loadSpec(root, file);
    if (!isFast(spec)) slow.push({ feature: spec.check.command[2], mutations: path.basename(file, '.mjs') });
  }
  expect(weekly).toEqual(slow);
});

it('records reviews without touching the rest of the file', () => {
  const spec = { covers: { file: 'package.json' }, mutations: [] };
  const source = "export default {\n  reviewed: {\n    'old.ts': 'abc',\n  },\n  mutations: [],\n};\n";
  expect(withReviewed(root, spec, source)).toMatch(
    /^export default \{\n {2}reviewed: \{\n {4}'package\.json': '[0-9a-f]{12}',\n {2}\},\n {2}mutations: \[\],\n\};\n$/,
  );
  expect(() => withReviewed(root, spec, 'export default {};')).toThrow('reviewed');
});
