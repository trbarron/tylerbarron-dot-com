// Mutations across the Pokémon fight state reducer and setup helpers that
// tests/unit/pokemonFight.test.ts must catch.

export default {
  check: 'tests/unit/pokemonFight.test.ts',
  covers: {
    file: 'app/features/pokemonFight/lib/field.ts',
    functions: ['calloutOf', 'stepMs', 'applyStep', 'toggle', 'filterSpecies', 'sampleSpecies'],
    notCovered: ['randomSeed', 'randomSquad'],
  },
  reviewed: {
    'app/features/pokemonFight/lib/field.ts': '523e362df2fe',
    'app/features/pokemonFight/lib/setup.ts': '5068c7d14028',
  },
  mutations: [
    {
      name: 'callout-adds-delay',
      promise: 'hit callouts take no extra step time',
      file: 'app/features/pokemonFight/lib/field.ts',
      from: 'export const stepMs = (step: Step) => (calloutOf(step) ? 0 : STEP_MS[step.k]);',
      to: 'export const stepMs = (step: Step) => STEP_MS[step.k];',
    },
    {
      name: 'callout-restarts-message',
      promise: 'hit callouts keep the current messageId without re-typing',
      file: 'app/features/pokemonFight/lib/field.ts',
      from: '  if (callout)\n    return {\n      ...field,\n      callouts: [...field.callouts, { side: step.s!, text: callout }],\n      log: [...field.log, { text: step.x! }],\n    };',
      to: '  if (callout)\n    return {\n      ...field,\n      messageId: field.messageId + 1,\n      callouts: [...field.callouts, { side: step.s!, text: callout }],\n      log: [...field.log, { text: step.x! }],\n    };',
    },
    {
      name: 'callouts-linger-after-next-move',
      promise: 'a new move clears prior hit callouts',
      file: 'app/features/pokemonFight/lib/field.ts',
      from: "  if (step.k === 'move' || step.k === 'in' || step.k === 'faint') next.callouts = [];",
      to: "  if (step.k === 'in' || step.k === 'faint') next.callouts = [];",
    },
    {
      name: 'faint-keeps-hp',
      promise: 'fainting sets HP to 0 and marks the fighter gone',
      file: 'app/features/pokemonFight/lib/field.ts',
      from: "    case 'faint':\n      return { ...fighter, hp: 0, gone: true };",
      to: "    case 'faint':\n      return { ...fighter, gone: true };",
    },
    {
      name: 'toggle-exceeds-max',
      promise: 'toggle refuses to add past the maximum list size',
      file: 'app/features/pokemonFight/lib/setup.ts',
      from: '  return list.length < max ? [...list, species] : list;',
      to: '  return [...list, species];',
    },
    {
      name: 'filter-case-sensitive',
      promise: 'filterSpecies matches case-insensitively',
      file: 'app/features/pokemonFight/lib/setup.ts',
      from: '  return pool.filter((species) => species.toLowerCase().includes(needle));',
      to: '  return pool.filter((species) => species.includes(needle));',
    },
    {
      name: 'sample-allows-duplicates',
      promise: 'sampleSpecies returns unique species without repeats',
      file: 'app/features/pokemonFight/lib/setup.ts',
      from: '  for (let i = 0; i < limit; i++) {\n    const j = i + Math.floor(random() * (copy.length - i));\n    [copy[i], copy[j]] = [copy[j], copy[i]];\n  }',
      to: '  for (let i = 0; i < limit; i++) {\n    const j = Math.floor(random() * copy.length);\n    copy[i] = copy[j];\n  }',
    },
  ],
};
