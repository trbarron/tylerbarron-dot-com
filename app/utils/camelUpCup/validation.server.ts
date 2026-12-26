// Fast-fail validation for Camel Up Cup bot submissions.
//
// The site queues and emails submitted code without executing it. These fast
// checks help contributors catch mistakes; the separate local tournament
// runner must independently validate and isolate any code it executes.

import { Author, BotName, MAX_BOT_FILE_BYTES } from '~/contracts/camelUpCup';

export { BOT_NAME_RE, MAX_BOT_FILE_BYTES } from '~/contracts/camelUpCup';

export const ALLOWED_IMPORTS = new Set([
  'math',
  'random',
  'itertools',
  'functools',
  'collections',
  'heapq',
  'bisect',
  'statistics',
  'operator',
  'copy',
  'time',
  'hashlib',
  'uuid',
  'dataclasses',
  'enum',
  'typing',
  'string',
  'array',
  'decimal',
  'fractions',
  'camelup',
  'playerinterface',
]);

const BANNED_CALL_RE = /\b(exec|eval|compile|open|input|breakpoint|__import__|globals|locals|vars)\s*\(/;
const DUNDER_ATTR_RE = /\.\s*__\w+__/;

/** The message for a bad bot name, or null. The rule is the contract's (app/contracts/camelUpCup.ts). */
export function validateBotName(name: unknown): string | null {
  const result = BotName.safeParse(name);
  return result.success ? null : result.error.issues[0].message;
}

export function validateAuthor(author: unknown): string | null {
  const result = Author.safeParse(author);
  return result.success ? null : result.error.issues[0].message;
}

/** Returns a list of problems (empty = passes the fast checks). The Pokémon Cup passes its own limits. */
export function validateBotCode(
  code: unknown,
  { imports = ALLOWED_IMPORTS, maxBytes = MAX_BOT_FILE_BYTES }: { imports?: Set<string>; maxBytes?: number } = {},
): string[] {
  if (typeof code !== 'string' || code.trim().length === 0) {
    return ['Bot file is empty.'];
  }
  if (new TextEncoder().encode(code).length > maxBytes) {
    return [`Bot file is too large (max ${maxBytes / 1024} KB).`];
  }

  const errors: string[] = [];

  for (const match of code.matchAll(/^[ \t]*(?:import[ \t]+([\w., \t]+)|from[ \t]+([\w.]+)[ \t]+import)/gm)) {
    const modules = match[1] ? match[1].split(',') : [match[2]];
    for (const mod of modules) {
      const root = mod.trim().split(/[ \t]/)[0].split('.')[0];
      if (root && !imports.has(root)) {
        errors.push(`Import of '${root}' is not allowed. Bots are stdlib-compute only.`);
      }
    }
  }

  if (BANNED_CALL_RE.test(code)) {
    errors.push('Calls to exec/eval/open/__import__ and similar are not allowed.');
  }
  if (DUNDER_ATTR_RE.test(code)) {
    errors.push('Dunder attribute access (like .__globals__) is not allowed.');
  }
  if (!/^[ \t]*class[ \t]+\w+/m.test(code) || !/def[ \t]+move[ \t]*\(/.test(code)) {
    errors.push('The file must define a class with a move(player, gamestate) method.');
  }

  return errors;
}
