import { readFileSync } from 'node:fs';
import path from 'node:path';

import { darkColors, lightColors } from '../src/constants/colors';
import {
  buildIdFrom,
  injectPwa,
  stampServiceWorker,
  SW_REGISTER_JS,
  SW_REGISTER_PATH,
} from './pwaHtml.mjs';

// What `expo export --platform web` writes, trimmed to the parts the injector
// touches.
const EXPORTED = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
    <title>LifeOS</title>
  </head>
  <body>
    <div id="root"></div>
  <script src="/_expo/static/js/web/index-abc.js" defer></script>
</body>
</html>
`;

const viewport = (html) => /<meta name="viewport" content="([^"]*)"/.exec(html)?.[1] ?? '';

describe('the exported page', () => {
  const html = injectPwa(EXPORTED);

  it('lets a reader pinch to zoom', () => {
    expect(viewport(html)).not.toMatch(/user-scalable\s*=\s*no/);
    expect(viewport(html)).not.toMatch(/maximum-scale/);
  });

  it('still covers the safe area, which is why the viewport is rewritten at all', () => {
    expect(viewport(html)).toContain('viewport-fit=cover');
    expect(viewport(html)).toContain('width=device-width');
  });

  it('hides the focus ring from the mouse, not from the keyboard', () => {
    expect(html).toContain('input:focus-visible');
    expect(html).toContain('outline: 2px solid currentColor');
    // Except inside a box that draws the ring itself.
    expect(html).toContain('[data-ringed] input:focus-visible');
    // The old rule hid it from everyone, and won every specificity fight.
    expect(html).not.toContain('outline: none !important');
  });

  it('registers the service worker from a file, so the CSP needs no inline script', () => {
    expect(html).toContain(`<script src="/${SW_REGISTER_PATH}" defer></script>`);
    expect(html).not.toMatch(/<script>[^<]/);
    expect(SW_REGISTER_JS).toContain("navigator.serviceWorker.register('/sw.js')");
  });

  it('adds the manifest and the iOS icons', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.json" />');
    expect(html).toContain('apple-touch-icon');
  });

  it('lets iOS put the page below the status bar', () => {
    // "black-translucent" lost the home-screen app its bottom 59pt on iOS 27.
    expect(html).not.toContain('apple-mobile-web-app-status-bar-style');
  });

  it('is painted in the app’s own background before the app runs', () => {
    expect(html).toContain(`html { background: ${lightColors.background}; }`);
    expect(html).toContain(
      `(prefers-color-scheme: dark) { html { background: ${darkColors.background}; } }`,
    );
  });

  it('can be run again over its own output', () => {
    expect(injectPwa(html)).toBe(html);
  });
});

describe('the service worker', () => {
  const html = injectPwa(EXPORTED).replace(
    '/_expo/static/js/web/index-abc.js',
    '/_expo/static/js/web/index-0123456789abcdef.js',
  );
  // Jest runs from the repo root; `import.meta` is not available under the
  // Expo babel preset.
  const source = readFileSync(path.join(process.cwd(), 'public', 'sw.js'), 'utf8');

  it('takes its cache name from the bundle hash, so each build gets its own', () => {
    const stamped = stampServiceWorker(source, buildIdFrom(html));
    expect(stamped).toContain("const BUILD_ID = '0123456789abcdef'");
    expect(stamped).not.toContain('__BUILD_ID__');
  });

  it('leaves the placeholder alone when there is no hashed bundle to name it after', () => {
    // Better an unversioned cache than one named after nothing.
    expect(buildIdFrom('<html></html>')).toBeNull();
    expect(stampServiceWorker(source, null)).toBe(source);
  });

  it('deletes the caches of every earlier build, including the old fixed name', () => {
    // 'lifeos-v1' never changed, so each deploy piled a new bundle into the
    // same cache and removed nothing — every version the device had ever seen
    // stayed on it until someone cleared site data.
    expect(source).toContain("n.startsWith('lifeos-')");
    expect(source).toContain('caches.delete(n)');
  });

  it('shows a pushed reminder, tagged by its id, and opens the app on a tap', () => {
    expect(source).toContain("addEventListener('push'");
    expect(source).toContain('showNotification(');
    expect(source).toContain('tag: message.tag');
    expect(source).toContain("addEventListener('notificationclick'");
    expect(source).toContain('openWindow(');
  });

  it('hands an open window the reminder’s link instead of reloading it', () => {
    // useReminderLinks listens for exactly this message.
    expect(source).toContain("postMessage({ type: 'lifeos:open', url: target.href })");
  });

  it('sets the app-icon count a reminder carries, and clears it at zero', () => {
    expect(source).toContain('setAppBadge(message.badge)');
    expect(source).toContain('clearAppBadge()');
  });

  it('serves hashed assets from the cache without asking the network', () => {
    expect(source).toMatch(/IMMUTABLE\s*=\s*\/\^\\\/\(_expo\\\/static\|assets\)/);
  });
});
