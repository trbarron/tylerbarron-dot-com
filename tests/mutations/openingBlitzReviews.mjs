// Mutations of Opening Blitz's spaced-repetition reviews, scheduler, and stats
// that tests/utils/openingBlitzProperties.test.ts must catch.

export default {
  check: 'tests/utils/openingBlitzProperties.test.ts',
  covers: {
    file: 'app/features/openingBlitz/lib/reviews.ts',
    functions: [
      'signature',
      'enroll',
      'schedule',
      'dueKeys',
      'positionWeight',
      'pickWeighted',
      'maiaFactor',
      'buildIndex',
      'pathTo',
      'updateStat',
      'recentOf',
    ],
    notCovered: ['matches', 'pickOpponentEdge'],
  },
  reviewed: {
    'app/features/openingBlitz/lib/reviews.ts': 'e6ecf027fa7b',
    'app/features/openingBlitz/lib/scheduler.ts': '84cd7453670d',
    'app/features/openingBlitz/lib/stats.ts': '89632e4a9482',
  },
  mutations: [
    {
      name: 'signature-unsorted',
      promise: 'signature is permutation-invariant',
      file: 'app/features/openingBlitz/lib/reviews.ts',
      from: "return [...book].sort().join(' ');",
      to: "return book.join(' ');",
    },
    {
      name: 'early-hit-advances',
      promise: 'an early right answer leaves the card unchanged',
      file: 'app/features/openingBlitz/lib/reviews.ts',
      from: '  if (old && !missed && old.due > today) return { card: old };\n',
      to: '',
    },
    {
      name: 'miss-keeps-level',
      promise: 'a miss resets level to 0',
      file: 'app/features/openingBlitz/lib/reviews.ts',
      from: 'const level = !old || missed ? 0 : Math.min(old.level + 1, INTERVALS.length - 1);',
      to: 'const level = !old ? 0 : Math.min(old.level + 1, INTERVALS.length - 1);',
    },
    {
      name: 'due-keys-includes-future',
      promise: 'dueKeys returns only cards with due <= today',
      file: 'app/features/openingBlitz/lib/reviews.ts',
      from: '.filter((c) => c.due <= today)',
      to: '.filter((c) => c.due <= today + 1)',
    },
    {
      name: 'due-keys-wrong-missed-order',
      promise: 'dueKeys puts missed cards before non-missed ties',
      file: 'app/features/openingBlitz/lib/reviews.ts',
      from: 'Number(b.missed) - Number(a.missed) ||',
      to: 'Number(a.missed) - Number(b.missed) ||',
    },
    {
      name: 'weight-unseen-wrong',
      promise: 'unseen positions have practice weight 3',
      file: 'app/features/openingBlitz/lib/scheduler.ts',
      from: 'if (!stat || stat.seen === 0) return 3;',
      to: 'if (!stat || stat.seen === 0) return 1;',
    },
    {
      name: 'weight-uncapped-slowness',
      promise: 'slowness is capped at 1 so weight never exceeds 10',
      file: 'app/features/openingBlitz/lib/scheduler.ts',
      from: 'const slowness = Math.min(1, stat.avgMs / s.clockMs);',
      to: 'const slowness = stat.avgMs / s.clockMs;',
    },
    {
      name: 'maia-no-floor',
      promise: 'maiaFactor floors low probabilities at MAIA_FLOOR',
      file: 'app/features/openingBlitz/lib/scheduler.ts',
      from: 'return Math.max(MAIA_FLOOR, prob ?? 0);',
      to: 'return prob ?? 0;',
    },
    {
      name: 'recent-no-window-cap',
      promise: 'updateStat keeps only the last RECENT_ANSWERS answers in recent',
      file: 'app/features/openingBlitz/lib/stats.ts',
      from: 'const recent = [...(prev.recent ?? []), ms].slice(-RECENT_ANSWERS);',
      to: 'const recent = [...(prev.recent ?? []), ms];',
    },
  ],
};
