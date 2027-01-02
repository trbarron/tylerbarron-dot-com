import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import importPlugin from 'eslint-plugin-import';
import globals from 'globals';

/**
 * Effects live in named custom hooks, never directly in a component. Most
 * effects in a component body are state that should be derived, or work
 * that belongs in an event handler; the rest sync with something outside
 * React, and a hook's name says what (useWindowEvent, useChessgroundSync).
 */
const EFFECT_HOOKS = new Set(['useEffect', 'useLayoutEffect']);
const effectsInHooks = {
  meta: {
    type: 'problem',
    messages: {
      notInHook:
        '{{effect}} belongs in a custom hook (a function named use…; shared ones go in app/hooks/), not in {{owner}}. First check whether it is needed at all: derive the value while rendering; do the work in the event handler; reset state with a `key`; read browser storage with useStoredValue; poll with usePolling; tick with useNow; listen to window events with useWindowEvent; measure an element with a ref callback; reach a callback’s latest version with useEffectEvent. An effect is for keeping something outside React in sync (a widget, a subscription, a request), and the hook’s name says which. See docs/code-standards.md (Effects).',
    },
    schema: [],
  },
  create(context) {
    const effectName = (callee) =>
      callee.type === 'Identifier'
        ? callee.name
        : callee.type === 'MemberExpression' && callee.property.type === 'Identifier'
          ? callee.property.name
          : null;
    return {
      CallExpression(node) {
        const effect = effectName(node.callee);
        if (!EFFECT_HOOKS.has(effect)) return;
        const fn = context.sourceCode
          .getAncestors(node)
          .reverse()
          .find((a) => a.type.endsWith('FunctionExpression') || a.type === 'FunctionDeclaration');
        const name = fn?.id?.name ?? (fn?.parent?.type === 'VariableDeclarator' ? fn.parent.id.name : undefined);
        if (name && /^use[A-Z0-9]/.test(name)) return;
        context.report({ node, messageId: 'notInHook', data: { effect, owner: name ?? 'an unnamed function' } });
      },
    };
  },
};

const RESTRICTED_IMPORT_PATHS = [
  {
    name: '@google/model-viewer',
    allowTypeImports: true,
    message:
      "Browser-only: a static import puts it in the Lambda's SSR bundle. Load it with `await import('@google/model-viewer')` inside an effect, as trophy-model.tsx does.",
  },
  {
    name: '@aws-sdk/client-sns',
    allowTypeImports: true,
    message:
      "The Lambda runtime provides this SDK and it is not bundled. Use `await import('@aws-sdk/client-sns')` where it is needed, as features/camel-up-cup/server/tournament.server.ts does.",
  },
  {
    name: '@aws-sdk/client-sesv2',
    allowTypeImports: true,
    message:
      "The Lambda runtime provides this SDK and it is not bundled. Use `await import('@aws-sdk/client-sesv2')` where it is needed, as features/pokemon-cup/server/entries.server.ts does.",
  },
];

const CHESSBOARD_IMPORT_PATTERN = {
  group: ['~/components/chessboard', './chessboard', '../components/chessboard'],
  allowTypeImports: true,
  message:
    "Import ~/components/board instead of chessboard.tsx directly: it lazy-loads chessground in the browser and holds the board's space.",
};

const CLIENT_CONTRACTS_IMPORT_PATTERN = {
  group: ['~/contracts', '~/contracts/*'],
  allowTypeImports: true,
  message: 'Browser code must import types only (`import type`) from ~/contracts so zod stays out of client bundles.',
};

const SHARED_RESTRICTED_SYNTAX = [
  {
    selector:
      "CallExpression[callee.name='setInterval'][arguments.0.type='Identifier'][arguments.0.name=/^(fetch|poll|load|refresh)/i]",
    message:
      'Poll with usePolling (app/hooks/use-polling.ts): it waits for each request before the next, pauses in hidden tabs, and restarts on `restartKey`.',
  },
  {
    selector: "CallExpression[callee.name='setInterval'] CallExpression[callee.name='fetch']",
    message:
      'Poll with usePolling (app/hooks/use-polling.ts): it waits for each request before the next, pauses in hidden tabs, and restarts on `restartKey`.',
  },
  {
    selector:
      "CallExpression[callee.name='fetch']:matches([arguments.0.value=/^\\x2fapi\\x2f/], [arguments.0.quasis.0.value.raw=/^\\x2fapi\\x2f/])",
    message:
      'Call the site’s own API with `request` (app/utils/request.ts): it sends and reads JSON, and its errors have a message to show.',
  },
  {
    selector:
      'JSXOpeningElement[name.name="a"]:has(JSXAttribute[name.name="href"][value.value=/^\\x2f/]):not(:has(JSXAttribute[name.name="download"])):not(:has(JSXAttribute[name.name="target"][value.value="_blank"]))',
    message:
      'Use React Router <Link to="..."> for internal links (add `reloadDocument` on <Link> for non-SPA endpoints, or `download` / `target="_blank"` on <a>).',
  },
];

export default tseslint.config(
  {
    ignores: [
      'build/**',
      'public/**',
      'server/**',
      '.react-router/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'node_modules/**',
      '.claude/**',
      'docs/**',
      // Built from the pokemon-cup-2k27 repository.
      'app/features/pokemon-fight/lib/cup-engine.client.js',
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.recommended,

  {
    files: ['**/*.{js,jsx,ts,tsx}'],
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
    },
    plugins: {
      react,
      'react-hooks': reactHooks,
      'jsx-a11y': jsxA11y,
      import: importPlugin,
      local: { rules: { 'effects-in-hooks': effectsInHooks } },
    },
    languageOptions: {
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.node },
    },
    settings: {
      react: { version: 'detect' },
      formComponents: ['Form'],
      linkComponents: [
        { name: 'Link', linkAttribute: 'to' },
        { name: 'NavLink', linkAttribute: 'to' },
      ],
      'import/internal-regex': '^~/',
      'import/resolver': {
        typescript: { alwaysTryTypes: true },
        node: { extensions: ['.ts', '.tsx'] },
      },
    },
    rules: {
      ...react.configs.flat.recommended.rules,
      ...react.configs.flat['jsx-runtime'].rules,
      ...jsxA11y.flatConfigs.recommended.rules,
      ...importPlugin.flatConfigs.recommended.rules,
      ...importPlugin.flatConfigs.typescript.rules,

      // React Hooks recommended (set explicitly for version stability).
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // React Compiler checks (eslint-plugin-react-hooks v7).
      'react-hooks/set-state-in-effect': 'error',
      'react-hooks/set-state-in-render': 'error',
      'react-hooks/static-components': 'error',
      'react-hooks/purity': 'error',
      'react-hooks/refs': 'error',
      'react-hooks/immutability': 'error',
      'react-hooks/globals': 'error',
      'react-hooks/use-memo': 'error',
      'react-hooks/error-boundaries': 'error',
      'local/effects-in-hooks': 'error',

      'react/no-unescaped-entities': 'off',
      'react/prop-types': 'off',
      'jsx-a11y/click-events-have-key-events': 'off',
      'jsx-a11y/no-static-element-interactions': 'off',
      'jsx-a11y/no-autofocus': 'off',
      'jsx-a11y/no-noninteractive-element-interactions': 'off',
      'import/no-named-as-default': 'off',
      // `virtual:posts-index` is served by a Vite plugin (scripts/lib/vite-posts.mjs), not a file.
      'import/no-unresolved': ['error', { ignore: ['^\\./build/', '^virtual:'] }],
      'import/no-cycle': 'error',

      'react/button-has-type': 'error',

      'react/forbid-dom-props': [
        'error',
        { forbid: [{ propName: 'style', message: 'Use Tailwind utility classes instead of inline styles' }] },
      ],

      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'separate-type-imports', disallowTypeAnnotations: false },
      ],

      'no-console': ['error', { allow: ['warn', 'error'] }],

      // Project rules from AGENTS.md, enforced here so they don't depend on
      // anyone reading it. Each message names the fix.
      // These, local/*, and the React Compiler rules above can't be disabled by
      // a comment: scripts/check-lint-disables.mjs (part of npm run lint) fails.
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: RESTRICTED_IMPORT_PATHS,
          patterns: [CHESSBOARD_IMPORT_PATTERN],
        },
      ],
      'no-restricted-syntax': ['error', ...SHARED_RESTRICTED_SYNTAX],
    },
  },

  // Browser modules import types only from ~/contracts so zod stays out of client bundles.
  {
    files: ['app/{components,hooks,utils,features}/**/*.{ts,tsx}'],
    ignores: ['**/*.server.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: RESTRICTED_IMPORT_PATHS,
          patterns: [CHESSBOARD_IMPORT_PATTERN, CLIENT_CONTRACTS_IMPORT_PATTERN],
        },
      ],
    },
  },

  // Board is the sole wrapper allowed to lazy-load chessboard.tsx.
  {
    files: ['app/components/board.tsx'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: RESTRICTED_IMPORT_PATHS,
          patterns: [CLIENT_CONTRACTS_IMPORT_PATTERN],
        },
      ],
    },
  },

  // Every modal goes through <Dialog> (built on app/components/modal.tsx).
  {
    files: ['app/**/*.tsx'],
    ignores: ['app/components/modal.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...SHARED_RESTRICTED_SYNTAX,
        {
          selector: 'JSXOpeningElement[name.name="dialog"]',
          message:
            'Use <Dialog> (~/components/dialog) instead of a raw <dialog>: it handles Escape, backdrop close, and focus trapping.',
        },
      ],
    },
  },

  // Type-checked rules on app source (kept off scripts/ and tests/ for speed).
  {
    files: ['app/**/*.{ts,tsx}', 'server.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
    },
  },

  // Storage can be blocked or full. session.ts has to tell blocked from empty.
  {
    files: ['app/**/*.{ts,tsx}'],
    ignores: ['app/utils/browser-storage.ts', 'app/features/book-club/lib/session.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        {
          name: 'localStorage',
          message: 'Use useStoredValue, readStorage or writeStorage (app/utils/browser-storage.ts).',
        },
      ],
    },
  },

  // Browser globals too: Playwright scripts reference them inside page.evaluate().
  {
    files: ['scripts/**/*.{js,mjs,cjs}', 'infra/**/*.mjs', '*.config.{js,ts,cjs,mjs}', 'eslint.config.js'],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      'no-console': 'off',
    },
  },

  {
    files: ['tests/**/*.{ts,tsx}', '**/*.test.{ts,tsx}', '**/*.spec.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      'no-console': 'off',
      'import/no-unresolved': ['error', { ignore: ['vitest'] }],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ExpressionStatement > CallExpression[callee.object.name="fc"][callee.property.name="assert"]',
          message: 'Await fc.assert: it returns a promise, and the test passes without it.',
        },
      ],
    },
  },

  {
    files: ['**/*.d.ts', '**/types/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
);
