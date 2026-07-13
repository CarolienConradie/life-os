// Silence noisy expected warnings from RN test renderer during store tests.
// Zustand v5 warns about set() during render in dev; tests explicitly drive
// mutations, so filter that specific message rather than blanket-mute console.
const originalWarn = console.warn;
console.warn = (...args) => {
  const first = typeof args[0] === 'string' ? args[0] : '';
  if (first.includes('An update to') && first.includes('inside a test was not wrapped in act'))
    return;
  originalWarn(...args);
};

// Provide a minimal `__DEV__` since we're in the Jest env, not Metro's.
if (typeof global.__DEV__ === 'undefined') global.__DEV__ = true;
