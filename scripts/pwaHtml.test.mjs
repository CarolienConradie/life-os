import { injectPwa, SW_REGISTER_JS, SW_REGISTER_PATH } from './pwaHtml.mjs';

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

  it('can be run again over its own output', () => {
    expect(injectPwa(html)).toBe(html);
  });
});
