import { NavigationContainer } from '@react-navigation/native';
import React, { useEffect } from 'react';

import { useBootstrapData } from '@/hooks/useBootstrap';
import { useForegroundSync } from '@/hooks/useForegroundSync';
import { useReminderSync } from '@/hooks/useReminderSync';
import { useTheme } from '@/hooks/useTheme';
import { OnboardingScreen } from '@/screens/OnboardingScreen';
import { SplashScreen } from '@/screens/SplashScreen';
import { useAuthStore } from '@/store/authStore';
import { startTodayTracking } from '@/store/todayStore';

import { AppNavigator } from './AppNavigator';
import { AuthNavigator } from './AuthNavigator';
import { toNavTheme } from './navTheme';

/**
 * Decides which zone of the app to show, purely from auth state:
 *
 *   initializing            → Splash
 *   unauthenticated         → Auth flow
 *   authed, no onboarding   → Onboarding
 *   authed, onboarded       → App
 *
 * Keeping this a single switch (rather than imperative navigation) means auth
 * changes — sign-in, sign-out, token expiry — re-route the user automatically.
 */
export function RootNavigator() {
  const theme = useTheme();
  const status = useAuthStore((s) => s.status);
  const onboardingComplete = useAuthStore((s) => s.profile?.onboardingComplete ?? false);

  useBootstrapData();
  useForegroundSync();
  useReminderSync();

  // Track local day / time-of-day boundaries app-wide so "today" can never go
  // stale while the app stays open (see todayStore).
  useEffect(() => startTodayTracking(), []);

  function renderZone() {
    if (status === 'initializing') return <SplashScreen />;
    if (status === 'unauthenticated') return <AuthNavigator />;
    if (!onboardingComplete) return <OnboardingScreen />;
    return <AppNavigator />;
  }

  return <NavigationContainer theme={toNavTheme(theme)}>{renderZone()}</NavigationContainer>;
}
