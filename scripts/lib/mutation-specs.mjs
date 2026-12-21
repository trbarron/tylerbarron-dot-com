// What tests/mutations/*.mjs promise, checked without running anything: shared
// by scripts/mutation-check.mjs, which runs them, and
// tests/scripts/mutationSpecs.test.ts, which fails the build when one is stale.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const MUTATIONS_DIR = 'tests/mutations';

/** Every mutation file, relative to the repository root. */
export const listSpecs = (root) =>
  fs
    .readdirSync(path.join(root, MUTATIONS_DIR))
    .filter((f) => f.endsWith('.mjs'))
    .sort()
    .map((f) => `${MUTATIONS_DIR}/${f}`);

export const loadSpec = async (root, file) => (await import(pathToFileURL(path.resolve(root, file)).href)).default;

/** Runs in Vitest. The others (Bombadil) start a browser and take minutes per mutation. */
export const isFast = (spec) => typeof spec.check === 'string';

/** Every source file the mutations break. */
export const coveredFiles = (spec) => [
  ...new Set([spec.covers.file, ...spec.mutations.map((m) => m.file ?? spec.covers.file)]),
];

/** The start of the file's git blob hash: a fingerprint of its content, which survives squash merges. */
export function fingerprint(root, file) {
  const content = fs.readFileSync(path.join(root, file));
  return createHash('sha1').update(`blob ${content.length}\0`).update(content).digest('hex').slice(0, 12);
}

/** How often a mutation's text occurs in the file it changes. It has to be exactly once. */
export const occurrences = (root, spec, mutation) =>
  fs.readFileSync(path.join(root, mutation.file ?? spec.covers.file), 'utf-8').split(mutation.from).length - 1;

/** Covered files whose content differs from when the mutations were last reviewed. */
export const changedSinceReview = (root, spec) =>
  coveredFiles(spec).filter((file) => spec.reviewed?.[file] !== fingerprint(root, file));

/** `source`, a mutation file's text, with its `reviewed` block set to the covered files' current content. */
export function withReviewed(root, spec, source) {
  const lines = coveredFiles(spec).map((file) => `    '${file}': '${fingerprint(root, file)}',\n`);
  const updated = source.replace(/^ {2}reviewed: \{[^}]*\},$/m, () => `  reviewed: {\n${lines.join('')}  },`);
  if (!/^ {2}reviewed: \{/m.test(updated)) throw new Error('no `reviewed: {},` block to update');
  return updated;
}
