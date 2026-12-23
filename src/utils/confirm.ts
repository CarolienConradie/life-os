import { Alert, Platform } from 'react-native';

export interface ConfirmOptions {
  title: string;
  message?: string;
  /** Label for the affirmative action. Defaults to "OK". */
  confirmLabel?: string;
  cancelLabel?: string;
  /** Styles the affirmative action as destructive on iOS. */
  destructive?: boolean;
}

type AskOnScreen = (options: ConfirmOptions) => Promise<boolean>;
let askOnScreen: AskOnScreen | null = null;

/** `ConfirmSheet` answers for as long as it is mounted. Returns the way out. */
export function answerConfirmsWith(ask: AskOnScreen): () => void {
  askOnScreen = ask;
  return () => {
    if (askOnScreen === ask) askOnScreen = null;
  };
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
 * On web the app asks in a tray or pop-up of its own (`ConfirmSheet`), like
 * everything else it opens, and falls back to `window.confirm` before that is
 * on screen. Elsewhere it keeps the native Alert. Resolves `true` only when the
 * user affirms.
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
    if (askOnScreen) return askOnScreen({ title, message, confirmLabel, cancelLabel, destructive });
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
