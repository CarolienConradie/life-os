import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { darkTheme, lightTheme, Theme } from '@/constants/theme';
import { useSettingsStore } from '@/store/settingsStore';

const ThemeContext = createContext<Theme>(lightTheme);

/**
 * Resolves the active theme from the user's preference (`light` / `dark` /
 * `system`) and the OS colour scheme, and provides it to the tree. Components
 * read it with `useTheme()` and build styles via `useThemedStyles`.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const mode = useSettingsStore((s) => s.themeMode);
  const system = useColorScheme();

  const theme = useMemo(() => {
    const resolved = mode === 'system' ? (system ?? 'light') : mode;
    return resolved === 'dark' ? darkTheme : lightTheme;
  }, [mode, system]);

  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}

/**
 * Builds a StyleSheet-like object from the current theme and memoises it per
 * theme reference. Usage:
 *   const styles = useThemedStyles((t) => ({ box: { backgroundColor: t.colors.surface } }));
 */
export function useThemedStyles<T extends Record<string, object>>(factory: (theme: Theme) => T): T {
  const theme = useTheme();
  // Intentionally keyed on `theme` only — `factory` is expected to be a stable,
  // module-level function that closes over nothing but its `theme` argument.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => factory(theme), [theme]);
}
