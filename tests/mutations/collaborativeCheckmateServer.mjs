// Requires a local Redis (`TEST_REDIS_URL=redis://localhost:6379`).

export default {
  // Matches collaborativeCheckmateGame.test.ts and collaborativeCheckmateConformance.test.ts.
  check: 'tests/integration/collaborativeCheckmate',
  needsRedis: true,
  covers: {
    file: 'app/utils/collaborativeCheckmate/game.server.ts',
    functions: ['CAS_SCRIPT', 'UNLOCK_SCRIPT', 'update', 'advance', 'joinGame'],
    notCovered: [
      'the presence write throttle',
      'TTLs',
      'NX on the decision lock: without it, claiming the turn still picks one decider',
    ],
  },
  reviewed: {
    'app/utils/collaborativeCheckmate/game.server.ts': '4a5526aa8dae',
  },
  mutations: [
    {
      name: 'save-ignores-version',
      promise: 'a save based on an old read is refused',
      from: "if (v or '') ~= ARGV[1] then return 0 end\n",
      to: '',
    },
    {
      name: 'unlock-without-owning',
      promise: 'a request only releases a lock it still holds',
      from: "if redis.call('GET', KEYS[1]) == ARGV[1] then",
      to: 'if true then',
    },
    {
      name: 'decide-without-claiming',
      promise: 'only the request that marked the turn as computing decides it',
      from: 'if (!computing || !began) return computing;',
      to: 'if (!computing) return computing;',
    },
    {
      name: 'start-counted-per-poll',
      promise: 'a started game is counted once',
      from: 'if (saved && started) {',
      to: 'if (started) {',
    },
    {
      name: 'finish-counted-per-worker',
      promise: 'a finished game is recorded once',
      from: 'if (applied && after?.result) await',
      to: 'if (after?.result) await',
    },
    {
      name: 'late-decision-applied',
      promise: 'a decision only applies to the turn it was made for',
      from: 'g && g.phase === phase && g.moves.length === ply ? applyMove',
      to: 'g ? applyMove',
    },
    {
      name: 'seated-before-present',
      promise: 'a player is recorded as present before being seated',
      from: '  await touch(id, player, {}, Date.now(), true);\n  let created = false;',
      to: '  let created = false;',
    },
    {
      name: 'rating-changed-by-joiner',
      promise: 'only the player who creates the game sets its options',
      from: 'return g ? join(g, player, Date.now())',
      to: 'return g ? join({ ...g, elo: elo ?? null }, player, Date.now())',
    },
    {
      name: 'maia-not-asked',
      promise: 'Maia answers for Black in a two-player game',
      from: 'isMaiasTurn(computing) ? await chooseMaiaMove(computing, maia) : await',
      to: 'await',
    },
  ],
};
