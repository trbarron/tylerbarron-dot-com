// Typed moves for Type Notation mode: SAN, forgiving about the things people
// type in a hurry (check marks, zeros for castling, a lowercase piece letter),
// but never coordinates like "e2e4": the point is practicing real notation.

import { Chess } from 'chess.js';

export type SanInputResult = { ok: true; uci: string; san: string } | { ok: false; reason: 'empty' | 'illegal' };

/** SAN without the check or mate mark, as people type it. */
const bare = (san: string) => san.replace(/[+#]$/, '');

/** The legal move `input` names in `fen`, or why there isn't one. Never throws. */
export function parseSanInput(fen: string, input: string): SanInputResult {
  let text = input.trim().replace(/[+#!?]+$/, '');
  if (!text) return { ok: false, reason: 'empty' };
  if (/^[0o]-[0o]-[0o]$/i.test(text)) text = 'O-O-O';
  else if (/^[0o]-[0o]$/i.test(text)) text = 'O-O';
  // A promotion without the "=", or with a lowercase piece: e8q, e8=q, dxe8Q.
  text = text.replace(
    /^([a-h](?:x[a-h])?[18])=?([qrbn])$/i,
    (_, square: string, piece: string) => `${square}=${piece.toUpperCase()}`,
  );

  let moves;
  try {
    moves = new Chess(fen).moves({ verbose: true });
  } catch {
    return { ok: false, reason: 'illegal' };
  }
  const find = (san: string) => moves.find((m) => bare(m.san) === san);

  // "b" is a pawn's file before it's a bishop: b4 and bxc3 are pawn moves, bc4 is Bc4.
  let move = find(text);
  if (!move && /^[nrqkb]/.test(text)) move = find(text[0].toUpperCase() + text.slice(1));
  if (!move) return { ok: false, reason: 'illegal' };
  return { ok: true, uci: move.from + move.to + (move.promotion ?? ''), san: move.san };
}
