import { Alert, Platform } from 'react-native';

interface ConfirmOptions {
  title: string;
  message?: string;
  /** Label for the affirmative action. Defaults to "OK". */
  confirmLabel?: string;
  cancelLabel?: string;
  /** Styles the affirmative action as destructive on iOS. */
  destructive?: boolean;
}

/**
 * Cross-platform confirmation dialog.
 *
 * `Alert.alert` with multiple buttons **does not work on react-native-web** —
 * RNW maps it to `window.alert`, which renders a single OK button and drops
 * every handler. Destructive confirmations therefore did nothing at all on web,
 * our primary deploy target: tapping "Delete" opened a dialog whose Delete
 * button didn't exist, so the record was never removed.
 *
 * This routes to `window.confirm` on web and keeps the native Alert elsewhere,
 * resolving `true` only when the user affirms.
 *
 * Named `confirmDialog` rather than `confirm` so it can never be confused
 * with — or silently fall through to — the DOM global.
 *
 * Use this instead of `Alert.alert` for anything the user must agree to.
 * One-way notices (no choice to make) can still use `Alert.alert`, which
 * degrades acceptably to `window.alert`.
 */
export function confirmDialog({
  title,
  message,
  confirmLabel = 'OK',
  cancelLabel = 'Cancel',
  destructive = false,
}: ConfirmOptions): Promise<boolean> {
  if (Platform.OS === 'web') {
    const text = message ? `${title}\n\n${message}` : title;
    // `window.confirm` is synchronous; wrap so callers have one async contract.
    return Promise.resolve(
      typeof window !== 'undefined' && typeof window.confirm === 'function'
        ? window.confirm(text)
        : false,
    );
  }

  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
      {
        text: confirmLabel,
        style: destructive ? 'destructive' : 'default',
        onPress: () => resolve(true),
      },
    ]);
  });
}
