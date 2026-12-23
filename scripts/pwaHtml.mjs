// The HTML the PWA injector adds to Expo's exported index.html, as one pure
// string → string function so it can be tested (scripts/pwaHtml.test.mjs)
// without a build. scripts/inject-pwa.mjs does the file IO around it.

// No `apple-mobile-web-app-status-bar-style`. With "black-translucent" iOS 27
// starts the page at the top of the screen but keeps it the status bar's height
// too short, and paints nothing in the last 59pt whatever the CSS says
// (https://bugs.webkit.org/show_bug.cgi?id=313800). Without it the page starts
// below the status bar and ends at the bottom edge. iOS reads this when the icon
// is added, so a phone that has the app keeps the old layout until it is removed
// and added again.
export const HEAD_TAGS = `
    <link rel="manifest" href="/manifest.json" />
    <meta name="theme-color" content="#2C2A26" />
    <meta name="description" content="A personal operating system for intentional living." />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="LifeOS" />`;

// `viewport-fit=cover` is what the safe-area padding below needs. What it does
// NOT need is `maximum-scale=1, user-scalable=no`: those stop anyone pinching
// to zoom, which is how people with low vision read a phone screen. iOS has
// ignored them since iOS 10 anyway, so they only ever bit Android users.
const VIEWPORT = 'width=device-width, initial-scale=1, viewport-fit=cover, shrink-to-fit=no';

// `outline: none` on :focus used to hide the browser's focus ring from everyone,
// including keyboard users, who then had no way to see where they were. Hide it
// only for pointer focus (:focus-visible is what the browser sets when a ring is
// warranted), and draw a clear one when it is. `currentColor` contrasts with the
// field's own background in both themes. A field that is a box round its input
// draws the ring on the box (src/components/ringed.ts), not a second one inside.
//
// No safe-area padding on <body>: the app clears the notch and the home
// indicator itself (src/components/safeEdges.ts, the tab bar, the demo
// banner), as it does on native. Expo's reset makes <body> 100% tall with
// overflow hidden, so padding there reserved nothing. It only made the page
// taller than the screen, by the home indicator's 34pt on an iPhone.
//
// The background is the app's own (lightColors and darkColors), painted before
// the bundle runs. iOS colours the status bar from the first paint, and a page
// with no background yet gave a black bar over the dark theme.
export const GLOBAL_CSS = `
    <style id="lifeos-global">
      html { background: #F7F6F2; }
      @media (prefers-color-scheme: dark) { html { background: #1A1916; } }
      input:focus:not(:focus-visible),
      textarea:focus:not(:focus-visible),
      [contenteditable]:focus:not(:focus-visible) { outline: none; }
      input:focus-visible,
      textarea:focus-visible,
      [contenteditable]:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
      [data-ringed] input:focus-visible,
      [data-ringed] textarea:focus-visible { outline: none; }
      input, textarea { -webkit-tap-highlight-color: transparent; }
    </style>`;

// Its own file rather than an inline <script>, so the Content-Security-Policy in
// vercel.json can say `script-src 'self'` with no 'unsafe-inline' escape hatch.
export const SW_REGISTER_PATH = 'sw-register.js';
export const SW_REGISTER_JS = `if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js').catch(function () {});
  });
}
`;

/** Add the manifest, icons, global CSS and SW registration. Idempotent. */
export function injectPwa(html) {
  let out = html.replace(/(<meta name="viewport" content=")[^"]*(")/, `$1${VIEWPORT}$2`);

  if (!out.includes('lifeos-global')) {
    out = out.replace('</head>', `${GLOBAL_CSS}\n  </head>`);
  }
  if (!out.includes('rel="manifest"')) {
    out = out.replace('</head>', `${HEAD_TAGS}\n  </head>`);
  }
  if (!out.includes(SW_REGISTER_PATH)) {
    out = out.replace('</body>', `  <script src="/${SW_REGISTER_PATH}" defer></script>\n</body>`);
  }
  return out;
}

/**
 * The build's identity: the content hash Metro puts in the bundle filename.
 *
 * Returns null when the page has no hashed bundle to read (a hand-written
 * fixture, a future exporter), which leaves the service worker's placeholder
 * alone rather than stamping something meaningless.
 */
export function buildIdFrom(html) {
  const match = /\/_expo\/static\/js\/web\/index-([0-9a-f]{8,})\.js/.exec(html);
  return match ? match[1] : null;
}

/**
 * Names the service worker's cache after this build, so a deploy starts a new
 * one and `activate` can delete the old. With a fixed name, every build's
 * output piled into the same cache and nothing ever removed it.
 */
export function stampServiceWorker(sw, buildId) {
  if (!buildId) return sw;
  return sw.replaceAll('__BUILD_ID__', buildId);
}
