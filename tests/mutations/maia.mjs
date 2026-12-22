// Mutations of Maia-3 encoding and Marginal Maia Mentor drill rules that
// tests/utils/maiaProperties.test.ts must catch.

export default {
  check: 'tests/utils/maiaProperties.test.ts',
  covers: {
    file: 'app/utils/chess/maia/maiaEncoding.ts',
    functions: [
      'mirrorSquare',
      'mirrorUci',
      'writeTokens',
      'vocabIndex',
      'vocabMove',
      'decodePolicy',
      'initialQueue',
      'advanceQueue',
      'afterTry',
      'gradeByScores',
      'extraGuesses',
    ],
    notCovered: ['formatEval', 'analysisUrl', 'withSearchEvals'],
  },
  reviewed: {
    'app/utils/chess/maia/maiaEncoding.ts': 'd1254976de33',
    'app/utils/maiaDrills/drill.ts': '699bcb1b7d2f',
  },
  mutations: [
    {
      name: 'mirror-off-by-one',
      promise: 'mirrorSquare flips rank 1..8 symmetrically (r <-> 9-r)',
      file: 'app/utils/chess/maia/maiaEncoding.ts',
      from: 'return square[0] + (9 - Number(square[1]));',
      to: 'return square[0] + (8 - Number(square[1]));',
    },
    {
      name: 'mirror-drops-promotion',
      promise: 'mirrorUci preserves any promotion suffix',
      file: 'app/utils/chess/maia/maiaEncoding.ts',
      from: 'return mirrorSquare(uci.slice(0, 2)) + mirrorSquare(uci.slice(2, 4)) + uci.slice(4);',
      to: 'return mirrorSquare(uci.slice(0, 2)) + mirrorSquare(uci.slice(2, 4));',
    },
    {
      name: 'write-tokens-skips-black-mirror',
      promise: 'writeTokens mirrors the position when Black is to move',
      file: 'app/utils/chess/maia/maiaEncoding.ts',
      from: "const rows = (turn === 'b' ? mirrorPlacement(placement) : placement).split('/');",
      to: "const rows = placement.split('/');",
    },
    {
      name: 'vocab-promo-stride',
      promise: 'vocabIndex and vocabMove agree on promotion indices',
      file: 'app/utils/chess/maia/maiaEncoding.ts',
      from: 'return 4096 + (from % 8) * 32 + (to % 8) * 4 + piece;',
      to: 'return 4096 + (from % 8) * 16 + (to % 8) * 4 + piece;',
    },
    {
      name: 'policy-no-black-mirror',
      promise: 'decodePolicy mirrors legal moves for Black before looking up logits',
      file: 'app/utils/chess/maia/maiaEncoding.ts',
      from: 'logit: logits[offset + vocabIndex(black ? mirrorUci(uci) : uci)],',
      to: 'logit: logits[offset + vocabIndex(uci)],',
    },
    {
      name: 'policy-unsorted',
      promise: 'decodePolicy sorts moves most likely first',
      file: 'app/utils/chess/maia/maiaEncoding.ts',
      from: '.sort((a, b) => b.prob - a.prob);',
      to: ';',
    },
    {
      name: 'queue-completed-first',
      promise: 'initialQueue puts uncompleted cards before completed ones',
      file: 'app/utils/maiaDrills/drill.ts',
      from: 'return [...shuffle(due, random), ...shuffle(rest, random)];',
      to: 'return [...shuffle(rest, random), ...shuffle(due, random)];',
    },
    {
      name: 'retry-on-last-try',
      promise: 'afterTry stops after MAX_TRIES wrong guesses',
      file: 'app/utils/maiaDrills/drill.ts',
      from: "if (verdict === 'wrong' && guesses.length < MAX_TRIES) return { kind: 'retry', misses: guesses };",
      to: "if (verdict === 'wrong' && guesses.length <= MAX_TRIES) return { kind: 'retry', misses: guesses };",
    },
    {
      name: 'grade-strict-margin',
      promise: 'gradeByScores accepts moves with zero win-chance drop',
      file: 'app/utils/maiaDrills/drill.ts',
      from: "verdict: winDrop(scores.target, scores.guess) <= marginWin ? 'also-good' : 'wrong',",
      to: "verdict: winDrop(scores.target, scores.guess) < marginWin ? 'also-good' : 'wrong',",
    },
    {
      name: 'extra-guesses-keeps-dups',
      promise: 'extraGuesses deduplicates repeated tries',
      file: 'app/utils/maiaDrills/drill.ts',
      from: '    if (seen.has(g.uci)) return false;\n    seen.add(g.uci);',
      to: '    if (seen.has(g.uci)) return false;',
    },
  ],
};
