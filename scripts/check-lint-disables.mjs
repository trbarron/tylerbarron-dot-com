#!/usr/bin/env node
/**
 * Fails when a comment switches off a rule that can't be switched off.
 *
 * Some lint rules encode a lesson: the React Compiler rules, the project's own
 * `local/*` rules, and the restricted imports and syntax in eslint.config.js.
 * Making one pass with `// eslint-disable-next-line …` hides the problem the
 * rule exists to catch. This runs outside ESLint on purpose: an ESLint rule
 * could itself be switched off by the comment it polices.
 *
 * Rules that may still be disabled with a reason (react-hooks/exhaustive-deps,
 * react/forbid-dom-props and the rest) are left to review.
 *
 *   node scripts/check-lint-disables.mjs        (also part of npm run lint)
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

/** Rules no comment may disable. */
export const LOCKED = [
  /^local\//,
  /^react-hooks\/(?!exhaustive-deps$)/,
  /^(@typescript-eslint\/)?no-restricted-(imports|syntax)$/,
];

const DIRECTIVE = /(?:\/\/|\/\*)\s*eslint-disable(?:-next-line|-line)?(?=[\s*]|$)([^\n]*)/g;

/** Problems in one file's text: [{ line, message }]. */
export function findLockedDisables(text) {
  const problems = [];
  for (const match of text.matchAll(DIRECTIVE)) {
    const line = text.slice(0, match.index).split('\n').length;
    // The rule list ends at a block comment's close or a `--` reason.
    const list = match[1]
      .split('*/')[0]
      .split(/\s--\s|\s--$/)[0]
      .trim();
    const rules = list
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean);
    if (rules.length === 0) {
      problems.push({
        line,
        message: 'a blanket eslint-disable switches off every rule, including locked ones. Name the rule.',
      });
      continue;
    }
    for (const rule of rules.filter((r) => LOCKED.some((re) => re.test(r))))
      problems.push({
        line,
        message: `${rule} can't be switched off with a comment. Change the code so it passes (the rule's message says how); if the rule is wrong, change it in eslint.config.js, where the change is reviewed.`,
      });
  }
  return problems;
}

// The check itself and its test hold example disables as data.
const SELF = new Set(['scripts/check-lint-disables.mjs', 'tests/scripts/checkLintDisables.test.ts']);

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = execSync('git ls-files -z -- "*.js" "*.mjs" "*.cjs" "*.jsx" "*.ts" "*.tsx"', { cwd: root })
    .toString()
    .split('\0')
    .filter((f) => f && !SELF.has(f) && fs.existsSync(path.join(root, f)));
  let count = 0;
  for (const file of files) {
    for (const { line, message } of findLockedDisables(fs.readFileSync(path.join(root, file), 'utf-8'))) {
      console.error(`${file}:${line}  ${message}`);
      count++;
    }
  }
  if (count) {
    console.error(`\n${count} locked rule(s) disabled by comment.`);
    process.exit(1);
  }
}
