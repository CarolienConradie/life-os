import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DemoBanner } from '@/components/DemoBanner';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { MilestoneToast } from '@/components/MilestoneToast';
import { UndoToast } from '@/components/UndoToast';
import { WebFrame } from '@/components/WebFrame';
import { IS_DEMO_BUILD } from '@/constants/demo';
import { ThemeProvider, useTheme } from '@/hooks/useTheme';
import { RootNavigator } from '@/navigation/RootNavigator';
import { SplashScreen } from '@/screens/SplashScreen';
import { notifications } from '@/services/notifications';
import { initSentry } from '@/services/sentry';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { activateDemo } from '@/utils/activateDemo';
import { setEinkPanelStyle } from '@/utils/einkPreview';

if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const style = document.createElement('style');
  // Same focus rule as GLOBAL_CSS in scripts/pwaHtml.mjs, so the dev server keeps the keyboard ring too.
  style.textContent =
    'input:focus:not(:focus-visible),textarea:focus:not(:focus-visible),' +
    '[contenteditable]:focus:not(:focus-visible){outline:none}' +
    'input:focus-visible,textarea:focus-visible,[contenteditable]:focus-visible' +
    '{outline:2px solid currentColor;outline-offset:2px}' +
    'input,textarea{-webkit-tap-highlight-color:transparent}' +
    'html,body{background:transparent}';
  document.head.appendChild(style);

  // Ensure viewport-fit=cover for safe-area support on mobile web
  const viewport = document.querySelector('meta[name="viewport"]');
  if (viewport && !viewport.getAttribute('content')?.includes('viewport-fit')) {
    viewport.setAttribute('content', viewport.getAttribute('content') + ', viewport-fit=cover');
  }
}

export default function App() {
  const [ready, setReady] = useState(false);
  const initializeAuth = useAuthStore((s) => s.initialize);
  const hydrateSettings = useSettingsStore((s) => s.hydrate);

  useEffect(() => {
    // The public demo reports nothing anywhere: strangers' sessions are not the
    // owner's errors to triage, and the demo build has no backend to send from.
    if (!IS_DEMO_BUILD) initSentry();
    notifications.configure();
    (async () => {
      await hydrateSettings();
      // The demo build has no accounts, so no Welcome or sign-in: it opens on
      // the same seeded demo the "See it with sample data" button gives the app.
      if (IS_DEMO_BUILD) activateDemo();
      else await initializeAuth();
      setReady(true);
    })();
  }, [hydrateSettings, initializeAuth]);

  const app = ready ? (
    <ErrorBoundary scope="Navigator">
      <RootNavigator />
    </ErrorBoundary>
  ) : (
    <SplashScreen />
  );

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <ThemedRoot>
            <ErrorBoundary scope="App root">
              <WebFrame>{IS_DEMO_BUILD ? <DemoBanner>{app}</DemoBanner> : app}</WebFrame>
              <UndoToast />
              <MilestoneToast />
            </ErrorBoundary>
          </ThemedRoot>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/**
 * Paints the full screen with the theme background and sets the status-bar
 * style globally. This ensures the system safe-area regions (iOS status bar
 * and home indicator) don't leak the OS default white/gray through the app.
 */
function ThemedRoot({ children }: { children: React.ReactNode }) {
  const theme = useTheme();

  // On web, also set document body bg so any safe-area or scroll bounce shows the theme color.
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.style.backgroundColor = theme.colors.background;
      document.body.style.backgroundColor = theme.colors.background;
    }
  }, [theme.colors.background]);

  useEffect(() => setEinkPanelStyle(theme.isEink), [theme.isEink]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      {children}
    </View>
  );
}
