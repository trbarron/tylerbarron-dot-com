// Mutations of Collaborative Checkmate's rules that its model check must catch.
// Run: npm run test:mutations (scripts/mutation-check.mjs).
//
// Each one is a single plausible bug, named by the promise it breaks. When the
// rules change, re-run this; a mutation whose text no longer matches has to be
// rewritten against the new code, not dropped.

export default {
  check: 'tests/utils/collaborativeCheckmateModel.test.ts',
  covers: {
    file: 'app/utils/collaborativeCheckmate/rules.ts',
    functions: ['join', 'act', 'vacateStale', 'teamReady', 'due', 'start', 'beginCompute', 'chooseMove', 'applyMove'],
    // Read paths, covered by collaborativeCheckmateRules.test.ts instead.
    notCovered: ['publicView', 'isOpen'],
  },
  // rules.ts as of the last review of the model and these mutations.
  reviewed: {
    'app/utils/collaborativeCheckmate/rules.ts': '10e5e33e449c',
  },
  mutations: [
    {
      name: 'join-twice',
      promise: 'a player holds at most one seat',
      from: '  if (seatOf(game, player)) return game;\n  const free',
      to: '  const free',
    },
    {
      name: 'switch-seats-after-ready',
      promise: 'a player who is ready stays in their seat',
      from: "    if (seat && game.seats[seat].ready) return { game, error: 'You can’t change seats after readying up.' };\n",
      to: '',
    },
    {
      name: 'unready-after-start',
      promise: 'nobody un-readies once the game has started',
      from: "    if (!ready && game.phase !== GamePhase.SETUP) return { game, error: 'The game has started.' };\n",
      to: '',
    },
    {
      name: 'pick-out-of-turn',
      promise: 'only the team to move picks a move',
      from: "  if (game.phase !== selectionPhase(team)) return { game, error: 'It isn’t your team’s turn.' };\n",
      to: '',
    },
    {
      name: 'pick-after-time',
      promise: 'no picks or lock-ins after the clock runs out',
      from: "  if (game.deadline !== null && now >= game.deadline) return { game, error: 'Time’s up for this move.' };\n",
      to: '',
    },
    {
      name: 'lock-in-without-move',
      promise: 'a locked-in seat has a move',
      from: "  if (!game.seats[seat].selection) return { game, error: 'Pick a move first.' };\n",
      to: '',
    },
    {
      name: 'leaver-keeps-state',
      promise: 'an emptied seat carries nothing over to the next player',
      from: "next = withLog(setSeat(next, seat, emptySeat()), now, 'system', `${player} left`);",
      to: "next = withLog(setSeat(next, seat, { player: null }), now, 'system', `${player} left`);",
    },
    {
      name: 'start-short-handed',
      promise: 'the game starts only when all four seats are filled and ready',
      from: 'return SEATS.every((s) => game.seats[s].player && game.seats[s].ready) ? ',
      to: 'return SEATS.some((s) => game.seats[s].player && game.seats[s].ready) ? ',
    },
    {
      name: 'stale-selection',
      promise: 'picks are cleared when a move is played',
      from: '{ ...game.seats[s], selection: null, lockedIn: false }',
      to: '{ ...game.seats[s], lockedIn: false }',
    },
    {
      name: 'clock-after-game-over',
      promise: 'a finished game has no running clock',
      from: '{ ...next, phase: GamePhase.COOLDOWN, deadline: null, result }',
      to: '{ ...next, phase: GamePhase.COOLDOWN, result }',
    },
  ],
};
