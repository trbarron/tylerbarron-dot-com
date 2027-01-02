export default {
  check: 'tests/utils/opening-blitz-model.test.ts',
  covers: {
    file: 'app/features/opening-blitz/lib/run.ts',
    functions: ['playerMoved', 'timedOut', 'opponentMoved', 'afterLine'],
    notCovered: ['practice', 'opening selection', 'clock display'],
  },
  reviewed: {
    'app/features/opening-blitz/lib/run.ts': 'cee5a4f7f57b',
  },
  mutations: [
    {
      name: 'late-move',
      promise: 'a delayed move is a timeout',
      from: 'if (state.deadline !== null && now >= state.deadline) return timedOut(state, rep);',
      to: '',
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
      from: 'state.strikes : state.strikes + 1;',
      to: 'state.strikes : state.strikes + 2;',
    },
    {
      name: 'revealed-miss',
      promise: 'a wrong move after the answer is shown costs nothing',
      from: "  if (state.status === 'revealed') return shown;\n",
      to: '',
    },
    {
      name: 'stale-reply',
      promise: 'a delayed opponent cannot restart a completed drill',
      from: "if (state.status !== 'opponent') return state;\n  const node = rep.nodes[edge.nextKey];",
      to: 'const node = rep.nodes[edge.nextKey];',
    },
  ],
};
