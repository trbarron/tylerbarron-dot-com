// Slow: each mutation starts a dev server and explores for up to 3 minutes.

export default {
  // Caught means a property was violated (exit 2), not that the run errored.
  check: {
    command: [
      'node',
      'scripts/bombadil.mjs',
      'chesser-guesser',
      '--time-limit',
      '3m',
      '--local',
      'http://localhost:5212',
    ],
    caughtExitCodes: [2],
  },
  covers: {
    file: 'app/routes/chesser-guesser.tsx',
    functions: ['submitEndlessGuess', 'ranked guesses', 'review mode', 'the board, slider and round panel'],
    notCovered: ['the leaderboard', 'which side counts as correct'],
  },
  mutations: [
    {
      name: 'board-always-white',
      promise: 'the board is seen from the side to move',
      file: 'app/features/chesser-guesser/components/game-board.tsx',
      from: 'orientation={orientation} />',
      to: 'orientation="white" />',
    },
    {
      name: 'button-shows-another-guess',
      promise: 'the submit button shows the guess it sends',
      file: 'app/features/chesser-guesser/components/move-controls.tsx',
      from: 'formatEval(sliderValue, { decimals: 2 })',
      to: 'formatEval(sliderValue + 10, { decimals: 2 })',
    },
    {
      name: 'difference-adds',
      promise: 'the difference is the gap between guess and eval',
      file: 'app/features/chesser-guesser/components/score-display.tsx',
      from: 'Math.abs(round.eval - round.guess)',
      to: 'Math.abs(round.eval + round.guess)',
    },
    {
      name: 'best-streak-lags',
      promise: 'the best streak is never behind the current one',
      from: 'if (newStreak > maxStreak) saveMaxStreak(newStreak);',
      to: 'if (newStreak > maxStreak + 1) saveMaxStreak(newStreak);',
    },
    {
      name: 'guess-while-reviewing',
      promise: 'review mode has no guess slider',
      from: '{!isReviewMode && (',
      to: '{gameMode && (',
    },
    {
      name: 'ranked-guess-never-settles',
      promise: 'the next ranked puzzle appears after a guess',
      file: 'app/features/chesser-guesser/hooks/use-ranked-day.ts',
      from: '        setTimeout(() => {\n          setHeld(null);\n',
      to: '        setTimeout(() => {\n',
    },
  ],
};
