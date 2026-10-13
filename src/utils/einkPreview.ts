import { Platform } from 'react-native';

/**
 * `?eink=1` / `?eink=0` in a query string, or undefined when it says nothing.
 * Takes the string rather than reading `window` so it can be tested anywhere.
 */
export function einkFromSearch(search: string): boolean | undefined {
  const value = new URLSearchParams(search).get('eink');
  if (value === '1' || value === 'true' || value === 'on') return true;
  if (value === '0' || value === 'false' || value === 'off') return false;
  return undefined;
}

/**
 * Reads the e-ink switch from the address bar on web, then takes it out of the
 * URL. It acts once, like flipping the toggle in Settings: left in place, a
 * reload would switch the preview back on after the user had turned it off.
 */
export function takeEinkFromUrl(): boolean | undefined {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
  const on = einkFromSearch(window.location.search);
  if (on === undefined) return undefined;
  const url = new URL(window.location.href);
  url.searchParams.delete('eink');
  window.history.replaceState(window.history.state, '', url.toString());
  return on;
}

const STYLE_ID = 'lifeos-eink-preview';

/**
 * What the theme can't reach, on web. The panel shows no colour at all, so a
 * habit's own colour, an emoji or a photo turns grey on it too; the filter
 * shows that honestly rather than pretending the data has no hue. And CSS
 * transitions — the web hover and press effects — are stopped outright, since
 * the panel can't play them. On the root element the filter leaves fixed
 * positioning alone, so sheets and toasts still sit where they should.
 */
export function setEinkPanelStyle(on: boolean) {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const existing = document.getElementById(STYLE_ID);
  if (!on) {
    existing?.remove();
    return;
  }
  if (existing) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent =
    'html{filter:grayscale(1)}' +
    '*,*::before,*::after{transition:none!important;animation:none!important;caret-color:#000}';
  document.head.appendChild(style);
}
