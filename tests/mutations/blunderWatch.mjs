// Mutations of Blunder Watch that its Bombadil specification must catch.
// Run: npm run test:mutations -- tests/mutations/blunderWatch.mjs (scripts/mutation-check.mjs).
// Slow: each one starts a dev server and explores for up to 3 minutes.
//
// Each one is a single plausible bug, named by the promise it breaks. When the
// playback code changes, re-run this; a mutation whose text no longer matches
// has to be rewritten against the new code, not dropped.

export default {
  // Caught means a property was violated (exit 2), not that the run errored.
  check: { command: ['node', 'scripts/bombadil.mjs', 'blunder-watch', '--time-limit', '3m'], caughtExitCodes: [2] },
  covers: {
    file: 'app/hooks/usePlayback.ts',
    functions: ['flagCurrentMove', 'the move timer'],
    notCovered: ['onFinish (score submission)', 'the username modal'],
  },
  // usePlayback.ts as of the last review of the specification and these mutations.
  syncedAt: 'd861f18',
  mutations: [
    {
      name: 'double-flag',
      promise: 'one flag per move',
      from: "if (phase !== 'playing' || hasFlaggedCurrentMove || currentMoveIndex < 0 || !game) return;",
      to: "if (phase !== 'playing' || currentMoveIndex < 0 || !game) return;",
    },
    {
      name: 'flag-on-blacks-move',
      promise: 'only White’s moves can be flagged',
      from: '    if (currentMoveIndex % 2 !== 0) return;\n',
      to: '',
    },
    {
      name: 'false-positive-costs-20',
      promise: 'a false positive costs 30 points',
      from: 'setLiveScore((prev) => prev - 30);',
      to: 'setLiveScore((prev) => prev - 20);',
    },
    {
      name: 'missed-blunder-stalls',
      promise: 'the game plays out automatically',
      from: '      } else {\n        advance();',
      to: '      } else if (!game.blunderIndices.includes(currentMoveIndex)) {\n        advance();',
    },
    {
      name: 'turn-badge-stuck-on-white',
      promise: 'the badge names the side to move',
      file: 'app/routes/blunderWatch.tsx',
      from: "        ? 'Black' // Black to move after White's move (even ply)",
      to: "        ? 'White'",
    },
    {
      name: 'move-counter-off-by-one',
      promise: '"n / 7" counts the moves played',
      file: 'app/routes/blunderWatch.tsx',
      from: '`${Math.max(0, playback.currentMoveIndex + 1)} / ${game.moves.length}`',
      to: '`${Math.max(0, playback.currentMoveIndex + 2)} / ${game.moves.length}`',
    },
  ],
};
