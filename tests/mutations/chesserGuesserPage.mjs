// Mutations of Chesser Guesser's page that its Bombadil specification must catch.
// Run: npm run test:mutations -- tests/mutations/chesserGuesserPage.mjs
// Slow: each one starts a dev server and explores for up to 3 minutes.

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
    file: 'app/routes/chesserGuesser.tsx',
    functions: ['submitEndlessGuess', 'submitDailyGuess', 'review mode', 'the board, slider and round panel'],
    notCovered: ['the leaderboard', 'which side counts as correct'],
  },
  mutations: [
    {
      name: 'board-always-white',
      promise: 'the board is seen from the side to move',
      file: 'app/components/ChesserGuesser/GameBoard.tsx',
      from: 'orientation={orientation} />',
      to: 'orientation="white" />',
    },
    {
      name: 'button-shows-another-guess',
      promise: 'the submit button shows the guess it sends',
      file: 'app/components/ChesserGuesser/MoveControls.tsx',
      from: 'formatEval(sliderValue, { decimals: 2 })',
      to: 'formatEval(sliderValue + 10, { decimals: 2 })',
    },
    {
      name: 'difference-adds',
      promise: 'the difference is the gap between guess and eval',
      file: 'app/components/ChesserGuesser/ScoreDisplay.tsx',
      from: 'Math.abs(lastEval - lastSlider)',
      to: 'Math.abs(lastEval + lastSlider)',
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
      from: '{!isReviewMode && (\n                    <MoveControls',
      to: '{gameMode && (\n                    <MoveControls',
    },
    {
      name: 'ranked-guess-never-settles',
      promise: 'the next ranked puzzle appears after a guess',
      from: '        setTimeout(() => {\n          setHeldPuzzle(null);\n',
      to: '        setTimeout(() => {\n',
    },
  ],
};
