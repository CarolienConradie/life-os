/**
 * Jest config built on top of `jest-expo`, which handles the RN transform, the
 * Expo module shims, and the AsyncStorage mock. We layer on:
 *   - the `@/` path alias (mirroring babel.config)
 *   - a shared setup file that resets Zustand-in-memory state between tests
 *   - a coverage focus on the "load-bearing" pure code (utils, store logic,
 *     sync layer) — component snapshots are not part of the target %.
 */
module.exports = {
  preset: 'jest-expo',
  setupFiles: ['<rootDir>/jest.setup.js'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  testMatch: [
    '<rootDir>/src/**/*.test.ts',
    '<rootDir>/src/**/*.test.tsx',
    // Build scripts that shape what ships (scripts/pwaHtml.mjs).
    '<rootDir>/scripts/**/*.test.mjs',
  ],
  // jest-expo's transform covers the app's extensions; the build scripts are ESM .mjs.
  transform: { '\\.mjs$': 'babel-jest' },
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'mjs', 'json', 'node'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|sentry-expo|native-base|react-native-svg))',
  ],
  // Everything the app ships, not a chosen subset. The previous list named
  // utils, store and sync only, so a component or a screen could not lower the
  // number — and the number was therefore not about the app.
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts'],
  coverageThreshold: {
    // Floors, a couple of points under what is actually covered today, so
    // ordinary churn does not trip them and a real regression does. They are
    // per-folder because one global number hides everything: 900 well-tested
    // lines of `utils` will absorb a whole untested service.
    //
    // Note what `global` means here: Jest applies it only to files that no path
    // threshold matched — so it is the floor for the UI layer, not for the app.
    // The whole-of-src number is 39.1% statements and is not enforced anywhere,
    // because enforcing it would let a well-covered util absorb an untested
    // screen, which is the failure mode this replaces.
    //
    // Measured 2026-09-21:
    //   utils      80.8 stmts / 82.3 lines / 83.9 funcs / 74.5 branches
    //   store      68.2 / 71.5 / 68.4 / 64.4
    //   constants  58.1 / 58.7 / 60.9 / 46.7
    //   services   49.7 / 53.5 / 48.0 / 32.5
    //   the rest    7.4 /  7.5 /  5.4 /  9.7   ← screens, components, features,
    //                                            hooks, navigation
    //   all of src 39.1 / 39.5 / 33.4 / 33.3
    //
    // The UI layer is where the tests are thin, and its floor is low because
    // that is the truth. It is not nothing: it stops the untested surface
    // growing faster than the tests for it, which is how it got here.
    './src/utils/': { statements: 78, lines: 80, functions: 80, branches: 72 },
    './src/store/': { statements: 65, lines: 68, functions: 65, branches: 61 },
    './src/constants/': { statements: 55, lines: 55, functions: 58, branches: 44 },
    './src/services/': { statements: 47, lines: 50, functions: 45, branches: 30 },
    global: { statements: 7, lines: 7, functions: 5, branches: 9 },
  },
};
