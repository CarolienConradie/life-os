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
    // The whole-of-src number is 62.7% statements and is not enforced anywhere,
    // because enforcing it would let a well-covered util absorb an untested
    // screen, which is the failure mode this replaces.
    //
    // Measured 2026-12-10, and the floors raised to two points under these.
    // They had stayed at the September figures while the tests grew, so the
    // UI layer could have fallen from 36% to 8% and passed:
    //   utils      94.2 stmts / 96.3 lines / 94.7 funcs / 84.6 branches
    //   store      82.4 / 86.5 / 83.0 / 78.3
    //   constants  88.3 / 90.3 / 95.2 / 75.1
    //   services   69.5 / 73.9 / 64.8 / 57.9
    //   the rest   36.5 / 37.2 / 31.7 / 31.0   ← screens, components, features,
    //                                            hooks, navigation
    //   all of src 62.7 / 64.0 / 56.1 / 54.1
    //
    // (2026-09-21: utils 80.8, store 68.2, constants 58.1, services 49.7,
    // the rest 7.4, all of src 39.1 statements.)
    //
    // The UI layer is where the tests are thin, and its floor is low because
    // that is the truth. It is not nothing: it stops the untested surface
    // growing faster than the tests for it, which is how it got here.
    './src/utils/': { statements: 92, lines: 94, functions: 92, branches: 82 },
    './src/store/': { statements: 80, lines: 84, functions: 81, branches: 76 },
    './src/constants/': { statements: 86, lines: 88, functions: 93, branches: 73 },
    './src/services/': { statements: 67, lines: 71, functions: 62, branches: 55 },
    global: { statements: 34, lines: 35, functions: 29, branches: 28 },
  },
};
