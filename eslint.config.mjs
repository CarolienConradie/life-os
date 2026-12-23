// Flat-config ESLint (v9+). Lean rules: this is a personal codebase, not an
// airport. Prettier owns formatting; ESLint owns correctness + import order.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import prettier from 'eslint-config-prettier';

import designTokensPlugin from './eslint-rules/design-tokens.mjs';

export default [
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      'dist-demo/**',
      '.expo/**',
      'coverage/**',
      'android/**',
      'ios/**',
      'public/**',
      'showcase/**',
      'scripts/**',
      // Deno runtime: see the note in tsconfig.json.
      'supabase/functions/**',
      // Other sessions' worktrees (gitignored): their copies aren't this tree,
      // and linting them failed the pre-push hook here.
      '.claude/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
      globals: {
        __DEV__: 'readonly',
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        fetch: 'readonly',
        URL: 'readonly',
        document: 'readonly',
        window: 'readonly',
        process: 'readonly',
      },
    },
    plugins: {
      react,
      lifeos: designTokensPlugin,
      'react-hooks': reactHooks,
      'simple-import-sort': simpleImportSort,
    },
    settings: { react: { version: 'detect' } },
    rules: {
      // React
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off',
      'react-hooks/rules-of-hooks': 'error',
      // An error, not a warning: a missing dependency is a stale value on
      // screen, which is a bug, and REM-02 was exactly that: the reminder
      // effect never re-ran after a timezone change. `npm run lint` also passes
      // --max-warnings 0, so a warning stops CI anyway; this says which of
      // these are defects rather than tidiness.
      'react-hooks/exhaustive-deps': 'error',

      // Imports
      'simple-import-sort/imports': 'warn',
      'simple-import-sort/exports': 'warn',

      // TS
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-empty-object-type': 'off',

      // Correctness
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      'no-empty': ['warn', { allowEmptyCatch: true }],

      // Design system: raw numbers where a token exists. See
      // eslint-rules/design-tokens.mjs for what it deliberately ignores.
      'lifeos/design-tokens': 'error',
    },
  },
  {
    files: ['src/**/*.tsx'],
    ignores: ['src/components/Pressable.tsx', '**/*.test.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react-native',
              importNames: ['Pressable'],
              message:
                "Use '@/components/Pressable': on the web React Native's drops hitSlop and accessibilityState.",
            },
          ],
        },
      ],
    },
  },
  {
    // Timestamps are stored in UTC, so their first ten characters are the UTC
    // day (the wrong day near local midnight). Tests may still build fixtures
    // this way; app code must use `localDayOf` (src/utils/date.ts).
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.property.name='slice'][arguments.length=2][arguments.0.value=0][arguments.1.value=10]",
          message:
            'slice(0, 10) on a timestamp gives the UTC day. Use localDayOf() or todayISO() from @/utils.',
        },
        {
          selector:
            "CallExpression[callee.property.name='startsWith'][callee.object.property.name=/At$/]",
          message:
            'A timestamp never starts with a local date. Compare localDayOf(timestamp) instead.',
        },
        {
          // react-native-safe-area-context pads every edge a list leaves out on
          // web, so edges={['top']} pads all four there. See safeEdges.ts.
          selector:
            "JSXOpeningElement[name.name='SafeAreaView'] > JSXAttribute[name.name='edges'] ArrayExpression",
          message:
            "On web a list of edges pads every edge. Use safeEdges('top', …) from @/components/safeEdges.",
        },
      ],
    },
  },
  {
    files: ['**/*.{js,mjs,cjs}', 'jest.setup.js'],
    languageOptions: {
      globals: {
        module: 'readonly',
        require: 'readonly',
        __dirname: 'readonly',
        global: 'readonly',
        console: 'readonly',
        process: 'readonly',
        exports: 'readonly',
      },
    },
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
      'no-undef': 'off',
    },
  },
  {
    files: ['**/*.test.{ts,tsx}', 'jest.setup.js'],
    languageOptions: {
      globals: {
        describe: 'readonly',
        it: 'readonly',
        test: 'readonly',
        expect: 'readonly',
        beforeAll: 'readonly',
        beforeEach: 'readonly',
        afterAll: 'readonly',
        afterEach: 'readonly',
        jest: 'readonly',
      },
    },
  },
  prettier,
];
