// Protocol spec manifest for tests/specs/multiple_choice_chess.py.
// Check with `npm run check:specs`; regenerate traces, replay conformance,
// and record reviewed files with `npm run sync:specs -- tests/specs/multiple_choice_chess.spec.mjs`.

export default {
  spec: 'tests/specs/multiple_choice_chess.py',
  traces: 'tests/specs/multiple_choice_chess.itf.ndjson',
  conformance: 'tests/integration/multipleChoiceChessConformance.test.ts',
  needsRedis: true,
  instance: 'fixed_atomic',
  property: 'all_safe',
  maxSteps: 25,
  runs: [
    { property: 'reached_complete', findings: 10, seed: 42 },
    { property: 'raced_join', findings: 5, seed: 101 },
    { property: 'raced_double_resign', findings: 5, seed: 202 },
    { property: 'raced_move_and_resign', findings: 5, seed: 303 },
    { property: 'raced_claim_and_reconnect', findings: 5, seed: 404 },
  ],
  models: [
    'app/utils/multipleChoiceChess/gameState.server.ts',
    'app/routes/api/multipleChoiceChess/join.ts',
    'app/routes/api/multipleChoiceChess/move.ts',
    'app/routes/api/multipleChoiceChess/resign.ts',
    'app/routes/api/multipleChoiceChess/claimWin.ts',
    'app/routes/api/multipleChoiceChess/state.ts',
  ],
  notModeled: [
    'game creation, lobby listing, and key TTLs',
    'Stockfish move ranking and legal-move validation (multipleChoiceChessMove.test.ts)',
  ],
  reviewed: {
    'app/utils/multipleChoiceChess/gameState.server.ts': 'e80545c00aa2',
    'app/routes/api/multipleChoiceChess/join.ts': '01bc7bc62a41',
    'app/routes/api/multipleChoiceChess/move.ts': 'c26ae96ebb17',
    'app/routes/api/multipleChoiceChess/resign.ts': '10e0f1eb0c5b',
    'app/routes/api/multipleChoiceChess/claimWin.ts': 'b14a822a2c14',
    'app/routes/api/multipleChoiceChess/state.ts': '7be629cb7f51',
  },
};
