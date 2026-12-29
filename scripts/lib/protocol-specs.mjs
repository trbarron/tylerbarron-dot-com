// What tests/specs/*.spec.mjs promise, checked without running Wunderspec or Redis:
// shared by scripts/protocol-specs.mjs (which lints, model-checks, generates traces,
// and syncs reviews) and tests/scripts/protocolSpecs.test.ts (which fails Vitest when
// a modeled file changes or a spec lacks a manifest).

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fingerprint } from './mutation-specs.mjs';

export const SPECS_DIR = 'tests/specs';
// Pin Wunderspec so deterministic ITF trace generation stays stable across CI runs.
export const WUNDERSPEC_VERSION = 'wunderspec==0.141.1';

export { fingerprint };

export const listProtocolSpecs = (root) =>
  fs
    .readdirSync(path.join(root, SPECS_DIR))
    .filter((f) => f.endsWith('.spec.mjs'))
    .sort()
    .map((f) => `${SPECS_DIR}/${f}`);

export const listWunderspecModules = (root) =>
  fs
    .readdirSync(path.join(root, SPECS_DIR))
    .filter((f) => f.endsWith('.py'))
    .sort()
    .map((f) => `${SPECS_DIR}/${f}`);

export const loadProtocolSpec = async (root, file) =>
  (await import(pathToFileURL(path.resolve(root, file)).href)).default;

/** Every production file modeled by this protocol spec, deduplicated in declared order. */
export const modeledFiles = (spec) => [...new Set(spec.models ?? [])];

/** Normalize `instance` or `instances` into `{ name, tag? }[]`. */
export const specInstances = (spec) => {
  const list = spec.instances ?? (spec.instance ? [spec.instance] : []);
  return list.map((entry) => (typeof entry === 'string' ? { name: entry } : entry));
};

/** Modeled files whose content differs from when the spec was last reviewed. */
export const changedSinceReview = (root, spec) =>
  modeledFiles(spec).filter((file) => spec.reviewed?.[file] !== fingerprint(root, file));

/** `source`, a `.spec.mjs` file's text, with its `reviewed` block set to the modeled files' current content. */
export function withReviewed(root, spec, source) {
  const lines = modeledFiles(spec).map((file) => `    '${file}': '${fingerprint(root, file)}',\n`);
  const updated = source.replace(/^ {2}reviewed: \{[^}]*\},$/m, () => `  reviewed: {\n${lines.join('')}  },`);
  if (!/^ {2}reviewed: \{/m.test(updated)) throw new Error('no `reviewed: {},` block to update');
  return updated;
}

/** Sort #set and #map entries so traces are byte-identical across Python runs and OSes. */
export function canonicalizeItf(value) {
  if (Array.isArray(value)) return value.map(canonicalizeItf);
  if (value && typeof value === 'object') {
    if ('#set' in value && Array.isArray(value['#set'])) {
      return {
        '#set': value['#set'].map(canonicalizeItf).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      };
    }
    if ('#map' in value && Array.isArray(value['#map'])) {
      return {
        '#map': value['#map']
          .map(([k, v]) => [canonicalizeItf(k), canonicalizeItf(v)])
          .sort((a, b) => JSON.stringify(a[0]).localeCompare(JSON.stringify(b[0]))),
      };
    }
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, canonicalizeItf(v)]));
  }
  return value;
}
