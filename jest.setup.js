// Silence noisy expected warnings from RN test renderer during store tests.
// Zustand v5 warns about set() during render in dev; tests explicitly drive
// mutations, so filter that specific message rather than blanket-mute console.
const isActNoise = (args) => {
  const first = typeof args[0] === 'string' ? args[0] : '';
  return first.includes('An update to') && first.includes('inside a test was not wrapped in act');
};

const originalWarn = console.warn;
console.warn = (...args) => {
  if (isActNoise(args)) return;
  originalWarn(...args);
};

// React logs the same act() complaint via console.error for component tests
// (e.g. the async icon-font load in AlertBar). Same narrow filter, so genuine
// errors still surface.
const originalError = console.error;
console.error = (...args) => {
  if (isActNoise(args)) return;
  originalError(...args);
};

// Provide a minimal `__DEV__` since we're in the Jest env, not Metro's.
if (typeof global.__DEV__ === 'undefined') global.__DEV__ = true;

// Mock AsyncStorage — jest-expo v54 doesn't auto-mock it, and several stores
// + utils import it transitively through storage.ts / settingsStore.ts.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Mock expo-notifications — imported by authStore.ts via notifications.ts
jest.mock('expo-notifications', () => ({
  requestPermissionsAsync: jest.fn(() => ({ status: 'granted' })),
  getPermissionsAsync: jest.fn(() => ({ status: 'granted' })),
  getExpoPushTokenAsync: jest.fn(() => ({ data: 'mock-token' })),
  addPushTokenListener: jest.fn(),
  removePushTokenListener: jest.fn(),
  setNotificationHandler: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(),
  removeNotificationResponseReceivedListener: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  cancelAllScheduledNotificationsAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(() => []),
  setNotificationChannelAsync: jest.fn(),
  AndroidImportance: { DEFAULT: 3 },
}));

// Mock expo-audio — its native module doesn't exist under Jest, and reading
// `.prototype` off the missing module throws at *import*, taking down every
// suite that transitively reaches completionFeedback.ts. The player is a
// fire-and-forget decoration, so a stub is enough.
jest.mock('expo-audio', () => ({
  createAudioPlayer: jest.fn(() => ({
    play: jest.fn(),
    pause: jest.fn(),
    seekTo: jest.fn(),
    remove: jest.fn(),
  })),
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
}));

// Supabase's realtime client resolves a WebSocket constructor at import time and
// throws when it can't find one. jsdom/node under Jest provides none, which made
// every store test fail at *import* (0 tests run) rather than on any assertion.
// A stub is enough: no test opens a realtime connection.
if (typeof global.WebSocket === 'undefined') {
  global.WebSocket = class {
    close() {}
    send() {}
    addEventListener() {}
    removeEventListener() {}
  };
}
