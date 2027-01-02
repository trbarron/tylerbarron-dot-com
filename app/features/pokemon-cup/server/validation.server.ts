// Fast checks for Pokémon Cup entries. They catch mistakes while the entrant is
// still on the page; the cup repository runs the full checks (every move, item
// and EV) before anything plays. Nothing submitted is executed here.

import { validateBotCode } from '~/features/camel-up-cup/server/validation.server';
import { MAX_BOT_BYTES } from '~/contracts/pokemon-cup';
import { POOL } from '../lib/pool';
import { RULES } from '../lib/rules';

/** Same list as python/sandbox.py in the cup repository. */
const IMPORTS = new Set(
  (
    'math random itertools functools collections heapq bisect statistics operator copy hashlib json ' +
    'dataclasses enum typing string array decimal fractions base64 zlib struct numpy pokemoncup playerinterface __future__'
  ).split(' '),
);

export function checkBot(code: string): string[] {
  const errors = validateBotCode(code, { imports: IMPORTS, maxBytes: MAX_BOT_BYTES });
  const made = /^RULES_VERSION\s*=\s*(\d+)/m.exec(code)?.[1];
  if (made && Number(made) !== RULES.version)
    errors.push(`This bot is for rules version ${made}. The current version is ${RULES.version}.`);
  return errors;
}

const id = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');
const SPECIES = new Map(POOL.map((name) => [id(name), name]));

interface SquadMember {
  species: string;
  item: string;
  moves: string[];
}

/** Reads the parts of a Showdown export the fast checks need. */
function readSquad(text: string): SquadMember[] {
  return text
    .replace(/\r/g, '')
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const [head, ...lines] = block.split('\n').map((line) => line.trim());
      const [who, item = ''] = head.split(' @ ');
      const name = who.replace(/\s*\((M|F)\)\s*$/, '').trim();
      return {
        species: /\(([^()]+)\)$/.exec(name)?.[1] ?? name, // "Nickname (Species)"
        item: item.trim(),
        moves: lines.filter((line) => line.startsWith('-')).map((line) => line.slice(1).trim()),
      };
    });
}

export function checkSquad(text: string): string[] {
  const squad = readSquad(text);
  if (squad.length !== 6) return [`A squad needs 6 Pokémon. This one has ${squad.length}.`];
  const errors: string[] = [];
  const species = new Set<string>();
  const items = new Set<string>();
  for (const mon of squad) {
    const key = id(mon.species);
    if (!SPECIES.has(key)) errors.push(`${mon.species.slice(0, 30)} is not in the pool.`);
    else if (species.has(key)) errors.push(`${mon.species} is in the squad twice.`);
    species.add(key);
    if (mon.item && items.has(id(mon.item))) errors.push(`Two Pokémon hold ${mon.item.slice(0, 30)}.`);
    items.add(id(mon.item));
    if (mon.moves.length < 1 || mon.moves.length > 4) errors.push(`${mon.species.slice(0, 30)} needs 1 to 4 moves.`);
  }
  return errors;
}
