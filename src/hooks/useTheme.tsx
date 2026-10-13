import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { darkTheme, einkTheme, lightTheme, Theme } from '@/constants/theme';
import { useSettingsStore } from '@/store/settingsStore';

const ThemeContext = createContext<Theme>(lightTheme);

/**
 * Resolves the active theme from the user's preference (`light` / `dark` /
 * `system`) and the OS colour scheme, and provides it to the tree. Components
 * read it with `useTheme()`. The e-ink preview, when on, wins over all three.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const mode = useSettingsStore((s) => s.themeMode);
  const eink = useSettingsStore((s) => s.einkPreview);
  const system = useColorScheme();

  const theme = useMemo(() => {
    if (eink) return einkTheme;
    const resolved = mode === 'system' ? (system ?? 'light') : mode;
    return resolved === 'dark' ? darkTheme : lightTheme;
  }, [eink, mode, system]);

  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}
