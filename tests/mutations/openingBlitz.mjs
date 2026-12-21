export default {
  check: 'tests/utils/openingBlitzModel.test.ts',
  covers: {
    file: 'app/features/openingBlitz/lib/run.ts',
    functions: [
      'playerMoved',
      'calledOutOfBook',
      'timedOut',
      'graded',
      'opponentMoved',
      'opponentDeviated',
      'withTopReply',
      'afterLine',
    ],
    notCovered: ['practice', 'opening selection', 'clock display'],
  },
  reviewed: {
    'app/features/openingBlitz/lib/run.ts': 'dc9649464182',
  },
  mutations: [
    {
      name: 'late-move',
      promise: 'a delayed move is a timeout',
      from: "if (state.deadline !== null && now >= state.deadline) return timedOut(state, rep);\n  if (state.status === 'deviation')",
      to: "if (state.status === 'deviation')",
    },
    {
      name: 'late-call',
      promise: 'a delayed call is a timeout',
      from: "if (state.deadline !== null && now >= state.deadline) return timedOut(state, rep);\n  if (state.status === 'player')",
      to: "if (state.status === 'player')",
    },
    {
      name: 'score-revealed',
      promise: 'playing a revealed move earns nothing',
      from: "if (state.status === 'player') {\n    const ms",
      to: "if (state.status === 'player' || state.status === 'revealed') {\n    const ms",
    },
    {
      name: 'double-strike',
      promise: 'one miss costs one strike',
      from: 'const strikes = state.strikes + 1;',
      to: 'const strikes = state.strikes + 2;',
    },
    {
      name: 'missing-grade',
      promise: 'a good engine verdict is logged',
      from: "answers: answer('right', [bestSan], points),",
      to: 'answers: state.answers,',
    },
    {
      name: 'stale-reply',
      promise: 'a delayed opponent cannot restart a completed drill',
      from: "if (state.status !== 'opponent') return state;\n  const node = rep.nodes[edge.nextKey];",
      to: 'const node = rep.nodes[edge.nextKey];',
    },
    {
      name: 'stale-feedback',
      promise: 'late Stockfish feedback cannot change a completed drill',
      from: "state.status !== 'between' || !san || !state.feedback",
      to: '!san || !state.feedback',
    },
  ],
};
