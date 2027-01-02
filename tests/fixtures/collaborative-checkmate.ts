import type { PublicGame } from '~/features/collaborative-checkmate/lib/types';

/** A whole game as the routes send it: API responses are checked against the contract. */
export const publicGame = (id = 'g1'): PublicGame => ({
  id,
  elo: null,
  phase: 'setup',
  fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  lastMove: null,
  deadline: null,
  serverNow: 0,
  seats: {
    t1p1: { player: null, ready: false, submitted: false, lockedIn: false },
    t1p2: { player: null, ready: false, submitted: false, lockedIn: false },
    t2p1: { player: null, ready: false, submitted: false, lockedIn: false },
    t2p2: { player: null, ready: false, submitted: false, lockedIn: false },
  },
  yourSeat: null,
  yourSelection: null,
  moveCount: 0,
  result: null,
  log: [],
});
