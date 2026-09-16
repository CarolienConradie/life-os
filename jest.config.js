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
  collectCoverageFrom: [
    'src/utils/**/*.ts',
    'src/store/**/*.ts',
    'src/services/sync*.ts',
    '!src/**/*.d.ts',
  ],
  coverageThreshold: {
    // Set intentionally low for the initial scaffold; tighten as coverage grows.
    global: {
      lines: 23,
      statements: 22,
      functions: 25,
      branches: 17,
    },
  },
};
