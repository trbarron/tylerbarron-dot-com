export default {
  check: 'tests/utils/chess-properties.test.ts',
  covers: {
    file: 'app/utils/chess/win-chance.ts',
    functions: ['winPercent', 'winDrop', 'formatEval', 'formatPawns', 'parseScore', 'scoreValue'],
    notCovered: ['createStockfishWorker'],
  },
  reviewed: {
    'app/utils/chess/win-chance.ts': 'cff910f0b038',
    'app/utils/chess/evaluation.ts': 'ca99892f1ec4',
    'app/utils/chess/stockfish.ts': '1642e29a0400',
  },
  mutations: [
    {
      name: 'win-percent-no-clamp',
      promise: 'winPercent clamps evals to ±1000 cp',
      file: 'app/utils/chess/win-chance.ts',
      from: 'const clamped = Math.max(-1000, Math.min(1000, cp));',
      to: 'const clamped = cp;',
    },
    {
      name: 'win-drop-inverted',
      promise: 'winDrop is non-negative when better >= worse',
      file: 'app/utils/chess/win-chance.ts',
      from: 'return winPercent(better) - winPercent(worse);',
      to: 'return winPercent(worse) - winPercent(better);',
    },
    {
      name: 'format-pawns-negative-zero',
      promise: 'formatPawns never displays -0.0',
      file: 'app/utils/chess/evaluation.ts',
      from: "  const pawns = Number((cp / 100).toFixed(decimals));\n  if (pawns === 0) return (0).toFixed(decimals);\n  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(decimals)}`;",
      to: '  const s = (cp / 100).toFixed(decimals);\n  return cp > 0 ? `+${s}` : s;',
    },
    {
      name: 'format-eval-wrong-threshold',
      promise: 'formatEval names the winner at ±10 pawns and beyond',
      file: 'app/utils/chess/evaluation.ts',
      from: 'const DECISIVE_CP = 1000;',
      to: 'const DECISIVE_CP = 1500;',
    },
    {
      name: 'score-value-mate-order',
      promise: 'sooner mates rank higher than slower mates',
      file: 'app/utils/chess/stockfish.ts',
      from: 'if (score.value > 0) return 100_000 - score.value;',
      to: 'if (score.value > 0) return 100_000 + score.value;',
    },
    {
      name: 'score-value-mated-order',
      promise: 'getting mated sooner ranks lower than getting mated later',
      file: 'app/utils/chess/stockfish.ts',
      from: 'return -100_000 - score.value;',
      to: 'return -100_000 + score.value;',
    },
  ],
};
