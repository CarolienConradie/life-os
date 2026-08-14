import { Platform } from 'react-native';

import { isAppleKeyboard, modifierKeyLabel, shortcutLabel } from './keyboard';

/** The three fields `isAppleKeyboard` reads, all optional — a real `Navigator`
 *  is far larger and none of the rest matters here. */
interface FakeNavigator {
  userAgentData?: { platform?: string };
  platform?: string;
  userAgent?: string;
}

/** Point the module's platform detection at a given host for one assertion. */
function withHost(os: string, nav: FakeNavigator | null, run: () => void) {
  const originalOS = Platform.OS;
  const originalNav = global.navigator;
  Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
  if (nav === null) {
    // @ts-expect-error deliberately simulating a host with no `navigator`
    delete global.navigator;
  } else {
    Object.defineProperty(global, 'navigator', { value: nav, configurable: true });
  }
  try {
    run();
  } finally {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    Object.defineProperty(global, 'navigator', { value: originalNav, configurable: true });
  }
}

describe('isAppleKeyboard', () => {
  it('is true on a Mac browser', () => {
    withHost('web', { platform: 'MacIntel' }, () => {
      expect(isAppleKeyboard()).toBe(true);
    });
  });

  it('is false on a Windows browser', () => {
    withHost('web', { platform: 'Win32' }, () => {
      expect(isAppleKeyboard()).toBe(false);
    });
  });

  it('is false on a Linux browser', () => {
    withHost('web', { platform: 'Linux x86_64' }, () => {
      expect(isAppleKeyboard()).toBe(false);
    });
  });

  it('prefers userAgentData.platform when present', () => {
    withHost('web', { userAgentData: { platform: 'Windows' }, platform: 'MacIntel' }, () => {
      expect(isAppleKeyboard()).toBe(false);
    });
  });

  it('falls back to the user agent when platform is empty', () => {
    withHost('web', { platform: '', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)' }, () => {
      expect(isAppleKeyboard()).toBe(true);
    });
  });

  it('is true on iOS and false on Android', () => {
    withHost('ios', null, () => expect(isAppleKeyboard()).toBe(true));
    withHost('android', null, () => expect(isAppleKeyboard()).toBe(false));
  });

  it('does not throw on a web host with no navigator', () => {
    withHost('web', null, () => {
      expect(isAppleKeyboard()).toBe(false);
    });
  });
});

describe('shortcut labels', () => {
  it('renders the Mac modifier on Apple hardware', () => {
    withHost('web', { platform: 'MacIntel' }, () => {
      expect(modifierKeyLabel()).toBe('⌘');
      expect(shortcutLabel('K')).toBe('⌘K');
    });
  });

  it('renders Ctrl+ elsewhere, so the hint matches the actual keyboard', () => {
    withHost('web', { platform: 'Win32' }, () => {
      expect(modifierKeyLabel()).toBe('Ctrl');
      expect(shortcutLabel('K')).toBe('Ctrl+K');
    });
  });
});
