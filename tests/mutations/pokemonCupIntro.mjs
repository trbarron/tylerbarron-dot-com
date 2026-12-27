// Mutations for the Gen 1 first-visit encounter picker that
// tests/unit/pokemonCupIntro.test.ts must catch.

export default {
  check: 'tests/unit/pokemonCupIntro.test.ts',
  covers: {
    file: 'app/utils/pokemonCup/intro.ts',
    functions: ['pickEncounter'],
    notCovered: [],
  },
  reviewed: {
    'app/utils/pokemonCup/intro.ts': '116e1e9732f6',
  },
  mutations: [
    {
      name: 'ignores-reduced-motion',
      promise: 'pickEncounter skips the wipe when reducedMotion is true',
      from: '  if (reducedMotion) return null;',
      to: '  if (false && reducedMotion) return null;',
    },
    {
      name: 'replays-after-seen',
      promise: 'pickEncounter returns null after INTRO_SEEN_KEY is stored',
      from: '      if (storage?.getItem(INTRO_SEEN_KEY) !== null) return null;',
      to: '      if (false && storage?.getItem(INTRO_SEEN_KEY) !== null) return null;',
    },
    {
      name: 'never-marks-seen',
      promise: 'pickEncounter records INTRO_SEEN_KEY on a first visit',
      from: '      storage?.setItem(INTRO_SEEN_KEY, choice);',
      to: '      void choice;',
    },
    {
      name: 'forced-overwrites-seen',
      promise: 'previewing via ?intro=1 does not overwrite the stored first-visit flag',
      from: '  if (!forced) {\n    try {\n      storage?.setItem(INTRO_SEEN_KEY, choice);',
      to: '  if (true) {\n    try {\n      storage?.setItem(INTRO_SEEN_KEY, choice);',
    },
    {
      name: 'ignores-query-preview',
      promise: '?intro=stripes|shrink|spiral previews that specific encounter',
      from: '  if (isEncounter(param)) return param;',
      to: '  if (false && isEncounter(param)) return param;',
    },
  ],
};
