import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from './Text';

interface Props {
  children: React.ReactNode;
  /** Optional label surfaced in the fallback UI so nested boundaries can
   *  identify which region crashed (e.g. "Dashboard", "Habits tab"). */
  scope?: string;
  /** Custom fallback renderer. Falls back to the default calm error card. */
  fallback?: (error: Error, reset: () => void) => React.ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Catches render-time errors so a single broken card doesn't take down the
 * whole screen. Wrap the RootNavigator once, and per-screen for the highest-
 * traffic surfaces (Dashboard, Tasks, Habits) so a bug in one feature is
 * survivable.
 *
 * Reporting: when a crash service (Sentry, Bugsnag) is wired later, hook it in
 * inside `componentDidCatch`.
 */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.error(`[ErrorBoundary${this.props.scope ? ` · ${this.props.scope}` : ''}]`, error, info);
    }
    void import('@/services/sentry').then(({ captureException }) => {
      captureException(error, {
        scope: this.props.scope ?? 'unknown',
        componentStack: info.componentStack,
      });
    });
  }

  reset = () => this.setState({ error: null });

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (this.props.fallback) return this.props.fallback(error, this.reset);
    return <DefaultFallback error={error} onReset={this.reset} scope={this.props.scope} />;
  }
}

function DefaultFallback({
  error,
  onReset,
  scope,
}: {
  error: Error;
  onReset: () => void;
  scope?: string;
}) {
  return (
    <View style={styles.wrap}>
      <Text variant="title">Something went sideways</Text>
      <Text variant="body" color="textMuted" style={styles.body}>
        {scope ? `A problem crept into ${scope}. ` : ''}Tap to try again — your data is safe.
      </Text>
      {__DEV__ && (
        <Text variant="caption" color="textMuted" style={styles.detail}>
          {error.message}
        </Text>
      )}
      <Pressable onPress={onReset} accessibilityRole="button" style={styles.button}>
        <Text variant="bodyStrong">Try again</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  body: { textAlign: 'center', maxWidth: 320 },
  detail: { textAlign: 'center', opacity: 0.6 },
  button: {
    marginTop: 8,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
