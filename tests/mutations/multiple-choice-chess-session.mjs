// The first three mutations are bugs this session code once had.

export default {
  check: 'tests/unit/multiple-choice-chess-session-model.test.ts',
  covers: {
    file: 'app/features/multiple-choice-chess/lib/session.ts',
    functions: ['pollInterval', 'receive', 'choicesReady', 'submit', 'saved', 'refused'],
    notCovered: ['the pause before choices appear', 'the engine’s retries and random fallback'],
  },
  reviewed: {
    'app/features/multiple-choice-chess/lib/session.ts': '66e6e58ca875',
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
      from: 'return { ...session, game: { ...known, whiteLastSeen, blackLastSeen } };',
      to: 'return session;',
    },
    {
      name: 'late-answer-rewinds',
      promise: 'an overtaken answer changes nothing',
      from: '  if (known && game.lastUpdated < session.lastUpdated) return session;\n',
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
      from: "known !== null && game.lastMove !== ''",
      to: "known !== null && game.status !== 'complete' && game.lastMove !== ''",
    },
    {
      name: 'opponent-move-wrong-color',
      promise: 'moves are credited to the side that made them',
      from: 'return { color: other(game.turn), san,',
      to: 'return { color: game.turn, san,',
    },
  ],
};
