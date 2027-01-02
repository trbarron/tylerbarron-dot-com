export default {
  check: 'tests/unit/beyond-the-book-properties.test.ts',
  covers: {
    file: 'app/features/beyond-the-book/lib/game.ts',
    functions: ['newGame', 'next', 'addMove', 'resign', 'gradeMove', 'review', 'parseGames', 'addSaved'],
    notCovered: ['knownReply', 'resultText', 'toPgn'],
  },
  reviewed: {
    'app/features/beyond-the-book/lib/game.ts': '5a408dfa1c92',
  },
  mutations: [
    {
      name: 'moves-cap-off-by-one',
      promise: 'the game completes after MOVES (5) player moves',
      from: "(by === 'player' && moves.filter((m) => m.by === 'player').length >= MOVES ? { kind: 'complete' as const } : null);",
      to: "(by === 'player' && moves.filter((m) => m.by === 'player').length > MOVES ? { kind: 'complete' as const } : null);",
    },
    {
      name: 'resign-overwrites-result',
      promise: 'resign is a no-op once a game has already ended',
      from: "return game.result ? game : { ...game, result: { kind: 'resigned' }, endedAt: at };",
      to: "return { ...game, result: { kind: 'resigned' }, endedAt: at };",
    },
    {
      name: 'next-ignores-result',
      promise: 'next() returns over once a game has a result',
      from: "  if (game.result) return 'over';\n",
      to: '',
    },
    {
      name: 'grade-against-worst',
      promise: 'a move is graded against the best move from its position',
      from: 'if (cp > bestCp) {',
      to: 'if (cp < bestCp) {',
    },
    {
      name: 'review-gifts-includes-player',
      promise: 'review().gifts contains only unacceptable opponent moves',
      from: "gifts: grades.filter((g): g is Grade => !!g && g.by === 'opponent' && !g.ok),",
      to: 'gifts: grades.filter((g): g is Grade => !!g && !g.ok),',
    },
    {
      name: 'review-largest-picks-min',
      promise: 'review().largest picks the player move with the largest loss',
      from: 'const largest = mine.reduce<Grade | null>((worst, g) => (g.loss > (worst?.loss ?? 0) ? g : worst), null);',
      to: 'const largest = mine.reduce<Grade | null>((worst, g) => (g.loss < (worst?.loss ?? Infinity) ? g : worst), null);',
    },
    {
      name: 'saved-no-dedup',
      promise: 'addSaved deduplicates by game id',
      from: 'return [entry, ...list.filter((g) => g.game.id !== entry.game.id)].slice(0, KEEP);',
      to: 'return [entry, ...list].slice(0, KEEP);',
    },
    {
      name: 'saved-no-cap',
      promise: 'addSaved caps saved games at KEEP',
      from: '.slice(0, KEEP);',
      to: ';',
    },
  ],
};
