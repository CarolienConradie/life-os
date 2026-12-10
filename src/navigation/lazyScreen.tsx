import React, { Suspense, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useTheme } from '@/hooks/useTheme';

/** How long a screen may take to load before a spinner shows. Most never get there. */
const SPINNER_DELAY_MS = 250;

/**
 * A screen loaded the first time it is opened, not with the app.
 *
 * On the web every `import()` becomes a file of its own in the export, so a
 * screen like Analytics no longer weighs on the first paint: only the tabs do.
 * On a phone the app is one bundle anyway, the import resolves at once, and the
 * fallback is a frame of background at most.
 */
export function lazyScreen<Props extends object>(
  load: () => Promise<React.ComponentType<Props>>,
): React.ComponentType<Props> {
  const Lazy = React.lazy(async () => ({ default: await load() }));
  function LazyScreen(props: Props) {
    return (
      <Suspense fallback={<ScreenLoading />}>
        <Lazy {...props} />
      </Suspense>
    );
  }
  return LazyScreen;
}

function ScreenLoading() {
  const theme = useTheme();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SPINNER_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View
      style={[styles.fill, { backgroundColor: theme.colors.background }]}
      accessibilityLabel="Loading"
    >
      {slow && <ActivityIndicator color={theme.colors.textMuted} />}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
