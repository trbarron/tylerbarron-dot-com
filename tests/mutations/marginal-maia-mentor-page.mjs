// Slow: each mutation starts a dev server and explores for up to 3 minutes.

export default {
  // Caught means a property was violated (exit 2), not that the run errored.
  check: {
    command: [
      'node',
      'scripts/bombadil.mjs',
      'marginal-maia-mentor',
      '--time-limit',
      '3m',
      '--local',
      'http://localhost:5213',
    ],
    caughtExitCodes: [2],
  },
  covers: {
    file: 'app/features/marginal-maia-mentor/components/drill.tsx',
    functions: ['record', 'the drill board and header', 'the cleared screen', 'the deck view', 'the source tabs'],
    notCovered: ['building a deck (needs Lichess or Chess.com)', 'progress from other devices'],
  },
  mutations: [
    {
      name: 'both-sources-selected',
      promise: 'one game source is selected at a time',
      file: 'app/components/segmented.tsx',
      from: "aria-selected={kind === 'tabs' ? selected : undefined}",
      to: "aria-selected={kind === 'tabs' ? true : undefined}",
    },
    {
      name: 'right-answers-not-attempts',
      promise: 'every answer counts as an attempt',
      from: 'attempted: s.attempted + 1,',
      to: 'attempted: s.attempted + (ok ? 0 : 1),',
    },
    {
      name: 'cleared-after-one',
      promise: 'a deck is cleared only once every card is solved',
      from: 'if (allSolved && !reviewing && !answer) {',
      to: 'if (solved > 0 && !reviewing && !answer) {',
    },
    {
      name: 'board-always-white',
      promise: 'the board is seen from the side to play',
      from: 'orientation={orientation}\n              playableColor',
      to: 'orientation="white"\n              playableColor',
    },
    {
      name: 'grading-never-finishes',
      promise: 'a move Stockfish has to grade gets its verdict',
      from: '      setChecking(false);\n',
      to: '',
    },
    {
      name: 'progress-overflows',
      promise: 'the deck view never shows more solved than there are cards',
      file: 'app/routes/marginal-maia-mentor.tsx',
      from: '            value={solved}\n',
      to: '            value={solved + 3}\n',
    },
  ],
};
