/** The runtime and model the server downloads for Maia: still there, still the pinned bytes, still playing chess. */

import { expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { maiaMove } from '~/utils/chess/maia/maia.server';

it('downloads Maia and gets a legal, common reply to 1. e4', async () => {
  const chess = new Chess();
  chess.move('e4');
  // 0: always the likeliest move.
  expect(['e7e5', 'c7c5']).toContain(await maiaMove(chess.fen(), 1500, () => 0));
}, 120_000);
