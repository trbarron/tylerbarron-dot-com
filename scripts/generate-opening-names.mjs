#!/usr/bin/env node
/**
 * Opening Blitz's opening names: position → "ECO Name", from Lichess's
 * chess-openings dataset (CC0, https://github.com/lichess-org/chess-openings).
 *
 *   node scripts/generate-opening-names.mjs
 *
 * Writes app/features/opening-blitz/lib/opening-names.json, minified (see .prettierignore).
 * Keys match `positionKey` in app/features/opening-blitz/lib/pgn-tree.ts: the FEN's first four fields.
 */
import { writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';

const SOURCE = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master';
const OUT = new URL('../app/features/opening-blitz/lib/opening-names.json', import.meta.url);

const best = new Map(); // key → { plies, label }
for (const file of ['a', 'b', 'c', 'd', 'e']) {
  const res = await fetch(`${SOURCE}/${file}.tsv`);
  if (!res.ok) throw new Error(`${file}.tsv: HTTP ${res.status}`);
  const rows = (await res.text()).trim().split('\n').slice(1);
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t');
    const chess = new Chess();
    chess.loadPgn(pgn);
    const key = chess.fen().split(' ').slice(0, 4).join(' ');
    const plies = chess.history().length;
    // A position reached by more than one named line keeps the shortest one's name.
    const prev = best.get(key);
    if (!prev || plies < prev.plies) best.set(key, { plies, label: `${eco} ${name}` });
  }
}

const names = Object.fromEntries([...best].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, v.label]));
writeFileSync(OUT, JSON.stringify(names) + '\n');
console.log(`${best.size} named positions → ${OUT.pathname}`);
