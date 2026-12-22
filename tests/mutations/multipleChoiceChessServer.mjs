// Mutations of Multiple Choice Chess's Redis layer that the real-Redis suites
// must catch: the race tests and the replayed protocol traces.
// Run: TEST_REDIS_URL=redis://localhost:6379 \
//   npm run test:mutations -- tests/mutations/multipleChoiceChessServer.mjs

export default {
  // Matches multipleChoiceChessGame.test.ts and multipleChoiceChessConformance.test.ts.
  check: 'tests/integration/multipleChoiceChess',
  needsRedis: true,
  covers: {
    file: 'app/utils/multipleChoiceChess/gameState.server.ts',
    functions: ['joinGame', 'touchPlayer', 'claimWinByAbandonment', 'applyMove', 'resignGame'],
    notCovered: ['publicView (tests/api/multipleChoiceChessState.test.ts)', 'TTLs'],
  },
  reviewed: {
    'app/utils/multipleChoiceChess/gameState.server.ts': 'b8549b027c8d',
  },
  mutations: [
    {
      name: 'join-taken-seat',
      promise: 'only one of several joiners gets the seat',
      from: "if redis.call('HGET', KEYS[1], 'status') ~= 'waiting' then return 0 end\n",
      to: '',
    },
    {
      name: 'poll-revives-expired-game',
      promise: 'a late poll never recreates an expired game',
      from: "if redis.call('EXISTS', KEYS[1]) == 0 or redis.call",
      to: 'if redis.call',
    },
    {
      name: 'claim-ignores-reconnect',
      promise: 'a claim fails once the opponent is back',
      from: 'if seen == 0 or (tonumber(ARGV[2]) - seen) < tonumber(ARGV[3]) then return 0 end\n',
      to: '',
    },
    {
      name: 'move-from-old-position',
      promise: 'a move sent twice applies once',
      from: "if redis.call('HGET', KEYS[1], 'fen') ~= ARGV[1] or redis.call('HGET', KEYS[1], 'status') ~= 'active' then",
      to: "if redis.call('HGET', KEYS[1], 'status') ~= 'active' then",
    },
    {
      name: 'move-after-game-over',
      promise: 'a finished game takes no more moves',
      from: "if redis.call('HGET', KEYS[1], 'fen') ~= ARGV[1] or redis.call('HGET', KEYS[1], 'status') ~= 'active' then",
      to: "if redis.call('HGET', KEYS[1], 'fen') ~= ARGV[1] then",
    },
    {
      name: 'move-leaves-mover-absent',
      promise: 'moving counts as being present',
      from: '    [moverSeenField]: String(now),\n',
      to: '',
    },
    {
      name: 'resign-overwrites-result',
      promise: 'a resignation never replaces a finished game’s result',
      from: "if redis.call('HGET', KEYS[1], 'status') ~= 'active' then return 0 end\nredis.call('HSET', KEYS[1], 'status', 'complete', 'result', ARGV[1]",
      to: "redis.call('HSET', KEYS[1], 'status', 'complete', 'result', ARGV[1]",
    },
  ],
};
