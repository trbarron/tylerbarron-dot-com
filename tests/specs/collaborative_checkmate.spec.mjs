// Protocol spec manifest for tests/specs/collaborative_checkmate.py.
// Check with `npm run check:specs`; regenerate traces, replay conformance,
// and record reviewed files with `npm run sync:specs -- tests/specs/collaborative_checkmate.spec.mjs`.

export default {
  spec: 'tests/specs/collaborative_checkmate.py',
  traces: 'tests/specs/collaborative_checkmate.itf.ndjson',
  conformance: 'tests/integration/collaborativeCheckmateConformance.test.ts',
  needsRedis: true,
  instances: [{ name: 'fixed_2_workers' }, { name: 'maia_2_workers', tag: { maia: true } }],
  property: 'all_safe',
  maxSteps: 30,
  runs: [
    { property: 'reached_finished', findings: 15, seed: 42 },
    { property: 'two_workers_raced_start', findings: 5, seed: 101 },
    { property: 'two_workers_computing', findings: 5, seed: 202 },
    { property: 'cross_turn_stale', findings: 5, seed: 303 },
  ],
  models: ['app/utils/collaborativeCheckmate/game.server.ts', 'app/utils/collaborativeCheckmate/rules.ts'],
  notModeled: [
    'presence write throttling and seat vacating (collaborativeCheckmateGame.test.ts)',
    'key TTLs and lobby listing pruning',
    'Stockfish move scoring and chess move legality (collaborativeCheckmateRules.test.ts)',
  ],
  reviewed: {
    'app/utils/collaborativeCheckmate/game.server.ts': '4a5526aa8dae',
    'app/utils/collaborativeCheckmate/rules.ts': '44025a230ac3',
  },
};
