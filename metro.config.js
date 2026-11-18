// Learn more: https://docs.expo.dev/guides/customizing-metro/
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// The app and the public demo are one codebase split by EXPO_PUBLIC_DEMO, which
// babel inlines into the transformed source. Metro's transform cache is not
// keyed on that value, so without this a second build can reuse the first one's
// output — build the demo, then the app, and the app ships as the demo. A cache
// per build keeps both right without clearing it between them.
config.cacheVersion = [config.cacheVersion, process.env.EXPO_PUBLIC_DEMO === '1' ? 'demo' : 'app']
  .filter(Boolean)
  .join(':');

module.exports = config;
