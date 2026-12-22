// Mutations across Pizza Rating, Chesser Guesser, Camel Up Cup, and Runescape
// Rascals that tests/utils/featureProperties.test.ts must catch.

export default {
  check: 'tests/utils/featureProperties.test.ts',
  covers: {
    file: 'app/utils/pizza/towns.ts',
    functions: [
      'placeSlug',
      'searchPlaces',
      'percentile',
      'selectDailyPuzzleIndices',
      'calculatePuzzleScore',
      'validateBotCode',
      'partyViewport',
      'insideMap',
      'pathInView',
    ],
    notCovered: ['loadPlaces', 'loadZips', 'findBySlug'],
  },
  reviewed: {
    'app/utils/pizza/towns.ts': '7f72eb459ea3',
    'app/utils/chesserGuesser/puzzleSelection.ts': '5912712766ab',
    'app/utils/camelUpCup/validation.server.ts': '45aca97638d7',
    'app/utils/runescapeRascals/mapViewport.ts': '53d89ac0b254',
  },
  mutations: [
    {
      name: 'pizza-slug-keeps-accents',
      promise: 'placeSlug strips diacritics',
      file: 'app/utils/pizza/towns.ts',
      from: "  return `${name}-${state}`\n    .toLowerCase()\n    .normalize('NFD')\n    .replace(/[̀-ͯ]/g, '')",
      to: '  return `${name}-${state}`\n    .toLowerCase()',
    },
    {
      name: 'pizza-comma-ignores-state',
      promise: 'comma-separated state query strictly filters to that state',
      file: 'app/utils/pizza/towns.ts',
      from: "if (!(state && query.includes(',')) && q.length >= 2) {",
      to: 'if (q.length >= 2) {',
    },
    {
      name: 'pizza-search-ignores-limit',
      promise: 'searchPlaces respects limit',
      file: 'app/utils/pizza/towns.ts',
      from: 'return results.slice(0, limit).map(placeTown);',
      to: 'return results.map(placeTown);',
    },
    {
      name: 'chesser-quarter-overlap',
      promise: 'selectDailyPuzzleIndices picks one index from each quarter',
      file: 'app/utils/chesserGuesser/puzzleSelection.ts',
      from: 'const start = quarter * quarterSize;',
      to: 'const start = 0;',
    },
    {
      name: 'chesser-score-signed',
      promise: 'calculatePuzzleScore is non-negative and symmetric',
      file: 'app/utils/chesserGuesser/puzzleSelection.ts',
      from: 'return Math.abs(guess - actual);',
      to: 'return guess - actual;',
    },
    {
      name: 'camel-allows-disallowed-import',
      promise: 'validateBotCode rejects imports outside ALLOWED_IMPORTS',
      file: 'app/utils/camelUpCup/validation.server.ts',
      from: 'if (root && !ALLOWED_IMPORTS.has(root)) {',
      to: 'if (false && root && !ALLOWED_IMPORTS.has(root)) {',
    },
    {
      name: 'camel-allows-banned-calls',
      promise: 'validateBotCode rejects calls to exec/eval/open/__import__',
      file: 'app/utils/camelUpCup/validation.server.ts',
      from: '  if (BANNED_CALL_RE.test(code)) {',
      to: '  if (false && BANNED_CALL_RE.test(code)) {',
    },
    {
      name: 'camel-allows-dunder-attr',
      promise: 'validateBotCode rejects dunder attribute access',
      file: 'app/utils/camelUpCup/validation.server.ts',
      from: '  if (DUNDER_ATTR_RE.test(code)) {',
      to: '  if (false && DUNDER_ATTR_RE.test(code)) {',
    },
    {
      name: 'rascals-wrong-aspect',
      promise: 'partyViewport keeps a 4:5 aspect ratio',
      file: 'app/utils/runescapeRascals/mapViewport.ts',
      from: 'const width = height * 0.8;',
      to: 'const width = height;',
    },
    {
      name: 'rascals-drops-trails',
      promise: 'partyViewport includes bot trail points inside the frame',
      file: 'app/utils/runescapeRascals/mapViewport.ts',
      from: '.flatMap((b) => [...(b.pos ? [b.pos] : []), ...(b.trail ?? [])])',
      to: '.flatMap((b) => (b.pos ? [b.pos] : []))',
    },
  ],
};
