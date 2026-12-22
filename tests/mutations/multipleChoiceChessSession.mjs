// Mutations of what a Multiple Choice Chess page does with the server's answers
// that its model test must catch. The first three are bugs it once had.
// Run: npm run test:mutations -- tests/mutations/multipleChoiceChessSession.mjs

export default {
  check: 'tests/utils/multipleChoiceChessSessionModel.test.ts',
  covers: {
    file: 'app/utils/multipleChoiceChess/session.ts',
    functions: ['pollInterval', 'receive', 'choicesReady', 'submit', 'saved', 'refused'],
    notCovered: ['the pause before choices appear', 'the engine’s retries and random fallback'],
  },
  reviewed: {
    'app/utils/multipleChoiceChess/session.ts': 'd975e561d849',
  },
  mutations: [
    {
      name: 'silent-on-own-turn',
      promise: 'a page polls on its own turn, so its player never looks gone',
      from: "    case 'my_choosing':\n      return 10_000;",
      to: "    case 'my_choosing':\n      return null;",
    },
    {
      name: 'fast-reply-missed',
      promise: 'a reply that beats the page’s next poll is still seen',
      from: "session.phase === 'submitting' ? { ...session, phase: 'opp_turn' } : session;",
      to: "session.phase === 'submitting' ? { ...session, phase: 'opp_turn', lastUpdated: session.lastUpdated + 2 } : session;",
    },
    {
      name: 'presence-frozen-between-moves',
      promise: 'the opponent’s last-seen time stays current between moves',
      from: 'return { ...session, game: { ...known, white_last_seen, black_last_seen } };',
      to: 'return session;',
    },
    {
      name: 'late-answer-rewinds',
      promise: 'an overtaken answer changes nothing',
      from: '  if (known && game.last_updated < session.lastUpdated) return session;\n',
      to: '',
    },
    {
      name: 'poll-interrupts-sending',
      promise: 'nothing interrupts a move being sent',
      from: "if (session.phase === 'submitting' || session.phase === 'game_over') return session;",
      to: "if (session.phase === 'game_over') return session;",
    },
    {
      name: 'late-choices-after-game-over',
      promise: 'choices for another position are ignored',
      from: "session.phase === 'my_thinking' && session.game?.fen === fen",
      to: "session.phase === 'my_thinking'",
    },
    {
      name: 'refused-move-stays',
      promise: 'a refused move leaves the board and history',
      from: "  session.phase === 'submitting' ? before : session;",
      to: "  session.phase === 'submitting' ? { ...session, phase: 'my_choosing' } : session;",
    },
    {
      name: 'mate-not-written-down',
      promise: 'the move that ends the game is in the history',
      from: "known !== null && game.last_move !== ''",
      to: "known !== null && game.status !== 'complete' && game.last_move !== ''",
    },
    {
      name: 'opponent-move-wrong-color',
      promise: 'moves are credited to the side that made them',
      from: 'return { color: other(game.turn), san,',
      to: 'return { color: game.turn, san,',
    },
  ],
};
