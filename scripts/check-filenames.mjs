#!/usr/bin/env node
/**
 * Fails when a file or folder isn't named in kebab-case: lowercase words
 * joined by hyphens, with dots only before extensions and suffixes
 * (`rate-limit.server.ts`). One rule for the whole repository, so nobody has
 * to remember which folder uses which. It also rules out names that differ
 * only by case, which work on macOS and break on S3 and in CI.
 *
 * The exceptions are names a tool looks for (KEEP) and React Router's own
 * syntax in app/routes/ (`$param`, `_index`, `[.]`).
 *
 *   node scripts/check-filenames.mjs        (also part of npm run lint)
 */

import { execFileSync } from 'node:child_process';
import path from 'node:path';

const KEEP = new Set(['README.md', 'AGENT.md', 'AGENTS.md', 'CLAUDE.md', 'DESIGN.md', 'SKILL.md']);

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ROUTE_SYNTAX = /^(_index|\$[A-Za-z]*)$/;

const isOk = (part, isRoute) => KEBAB.test(part) || (isRoute && ROUTE_SYNTAX.test(part));

const kebab = (part) =>
  part
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();

/** The path `file` should have, or null when its name is fine. */
export function suggestName(file) {
  const isRoute = file.startsWith('app/routes/');
  const fixed = file
    .split('/')
    .map((segment) => {
      if (KEEP.has(segment)) return segment;
      const [, dot, name] = /^(\.?)(.*)$/.exec(segment);
      return (
        dot +
        name
          .split(isRoute ? /(\[\.\]|\.)/ : /(\.)/)
          .map((part) => (part === '.' || part === '[.]' || isOk(part, isRoute) ? part : kebab(part)))
          .join('')
      );
    })
    .join('/');
  return fixed === file ? null : fixed;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = path.resolve(import.meta.dirname, '..');
  // New files count before they are committed; ignored ones never do.
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root })
    .toString()
    .split('\0')
    .filter(Boolean);
  const problems = files.map((file) => [file, suggestName(file)]).filter(([, name]) => name);
  for (const [file, name] of problems) console.error(`${file}  should be  ${name}`);
  if (problems.length) {
    console.error(
      `\n${problems.length} name(s) not in kebab-case. Rename with git mv, then update what refers to them.`,
    );
    process.exit(1);
  }
}
