/**
 * Every Wunderspec protocol model in `tests/specs/` has a manifest, stays in sync
 * with the production files it models, keeps valid committed traces, and triggers
 * `🧬 Formal checks` in CI. Runs on every `npm test` without Python or Redis.
 */

import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { formalByFiles } from '../../scripts/ci-gates.mjs';
import {
  changedSinceReview,
  listProtocolSpecs,
  listWunderspecModules,
  loadProtocolSpec,
  modeledFiles,
  specInstances,
  withReviewed,
} from '../../scripts/lib/protocol-specs.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const manifests = listProtocolSpecs(root);

it('gives every Wunderspec module in tests/specs/ a .spec.mjs manifest', () => {
  const expected = listWunderspecModules(root).map((f) => f.replace(/\.py$/, '.spec.mjs'));
  expect(manifests).toEqual(expected);
});

describe.each(manifests)('%s', (file) => {
  let spec: Awaited<ReturnType<typeof loadProtocolSpec>>;
  beforeAll(async () => {
    spec = await loadProtocolSpec(root, file);
  });

  it('declares existing spec, trace, conformance, and modeled files', () => {
    expect(specInstances(spec).length).toBeGreaterThan(0);
    for (const { name } of specInstances(spec)) expect(name).toBeTruthy();
    expect(spec.property).toBeTruthy();
    expect(spec.runs?.length).toBeGreaterThan(0);
    expect(modeledFiles(spec).length).toBeGreaterThan(0);

    for (const rel of [spec.spec, spec.traces, spec.conformance, ...modeledFiles(spec)]) {
      expect(fs.existsSync(path.join(root, rel)), `${rel} must exist`).toBe(true);
    }
  });

  it('was reviewed against every modeled file as it is now', () => {
    expect(
      changedSinceReview(root, spec),
      `Does ${spec.spec} need updating for these changes? Review it, then: npm run sync:specs -- ${file}`,
    ).toEqual([]);
  });

  it('has committed ITF traces matching the declared runs', () => {
    const perInstance = spec.runs.reduce((sum: number, r: { findings: number }) => sum + r.findings, 0);
    const expectedCount = specInstances(spec).length * perInstance;
    const raw = fs.readFileSync(path.join(root, spec.traces), 'utf-8').trim();
    const lines = raw ? raw.split('\n') : [];
    expect(lines).toHaveLength(expectedCount);
    for (const line of lines) {
      const parsed = JSON.parse(line) as { states?: unknown[] };
      expect(Array.isArray(parsed.states) && parsed.states.length > 0).toBe(true);
    }
  });

  it('runs in CI when its spec, traces, conformance test, manifest, or modeled code changes', () => {
    for (const changed of [file, spec.spec, spec.traces, spec.conformance, ...modeledFiles(spec)]) {
      expect(formalByFiles([changed]).run, changed).toBe(true);
    }
  });
});

it('runs npm run check:specs in deploy.yml formal checks', () => {
  const workflow = parse(fs.readFileSync(path.join(root, '.github/workflows/deploy.yml'), 'utf-8'));
  const formalSteps = workflow.jobs.formal.steps as { run?: string }[];
  expect(formalSteps.some((s) => s.run?.includes('npm run check:specs'))).toBe(true);
  expect(formalByFiles(['scripts/protocol-specs.mjs']).run).toBe(true);
  expect(formalByFiles(['scripts/lib/protocol-specs.mjs']).run).toBe(true);
});

it('records reviews without touching the rest of the manifest', () => {
  const spec = { models: ['package.json'] };
  const source = "export default {\n  reviewed: {\n    'old.ts': 'abc',\n  },\n};\n";
  expect(withReviewed(root, spec, source)).toMatch(
    /^export default \{\n {2}reviewed: \{\n {4}'package\.json': '[0-9a-f]{12}',\n {2}\},\n\};\n$/,
  );
  expect(() => withReviewed(root, spec, 'export default {};')).toThrow('reviewed');
});
