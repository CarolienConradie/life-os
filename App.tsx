import React, { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '@/hooks/useTheme';
import { WebFrame } from '@/components/WebFrame';
import { RootNavigator } from '@/navigation/RootNavigator';
import { SplashScreen } from '@/screens/SplashScreen';
import { notifications } from '@/services/notifications';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';

if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.textContent =
    'input:focus,textarea:focus,[contenteditable]:focus{outline:none!important}' +
    'input,textarea{-webkit-tap-highlight-color:transparent}';
  document.head.appendChild(style);

  // Ensure viewport-fit=cover for safe-area support on mobile web
  const viewport = document.querySelector('meta[name="viewport"]');
  if (viewport && !viewport.getAttribute('content')?.includes('viewport-fit')) {
    viewport.setAttribute(
      'content',
      viewport.getAttribute('content') + ', viewport-fit=cover'
    );
  }
}

/**
 * App root. Hydrates persisted settings and bootstraps the auth session before
 * handing off to the navigator. The splash stays up until both are ready so the
 * first frame the user sees is already themed and routed correctly.
 */
export default function App() {
  const [ready, setReady] = useState(false);
  const initializeAuth = useAuthStore((s) => s.initialize);
  const hydrateSettings = useSettingsStore((s) => s.hydrate);

  useEffect(() => {
    notifications.configure();
    (async () => {
      await hydrateSettings();
      await initializeAuth();
      setReady(true);
    })();
  }, [hydrateSettings, initializeAuth]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <WebFrame>{ready ? <RootNavigator /> : <SplashScreen />}</WebFrame>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
