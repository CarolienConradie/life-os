import { Platform } from 'react-native';

/**
 * Keyboard-shortcut labels that match the machine the app is actually running
 * on. The palette binds `metaKey || ctrlKey`, so both modifiers always work —
 * this only decides which one to *show*. Rendering "⌘K" on Windows/Linux reads
 * as a shortcut that doesn't exist here.
 */

/** True when the current host is a Mac (or iPad/iPhone with a keyboard). */
export function isAppleKeyboard(): boolean {
  if (Platform.OS === 'ios') return true;
  if (Platform.OS !== 'web') return false;
  if (typeof navigator === 'undefined') return false;
  // `userAgentData.platform` is the modern signal; `platform`/`userAgent` are
  // the fallbacks still needed on Safari and Firefox.
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const source = nav.userAgentData?.platform || nav.platform || nav.userAgent || '';
  return /Mac|iPhone|iPad|iPod/i.test(source);
}

/** "⌘" on Apple hardware, "Ctrl" elsewhere. */
export function modifierKeyLabel(): string {
  return isAppleKeyboard() ? '⌘' : 'Ctrl';
}

/** Formats a modifier shortcut for display, e.g. "⌘K" / "Ctrl+K". */
export function shortcutLabel(key: string): string {
  return isAppleKeyboard() ? `⌘${key}` : `Ctrl+${key}`;
}
