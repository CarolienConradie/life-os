import { NavigationContainer } from '@react-navigation/native';
import React, { useEffect, useRef } from 'react';

import { useAppBadge } from '@/hooks/useAppBadge';
import { useBootstrapData } from '@/hooks/useBootstrap';
import { useForegroundSync } from '@/hooks/useForegroundSync';
import { useRecordAppOpen } from '@/hooks/useRecordAppOpen';
import { useReminderSync } from '@/hooks/useReminderSync';
import { useScreenTracking } from '@/hooks/useScreenTracking';
import { useTheme } from '@/hooks/useTheme';
import { OnboardingScreen } from '@/screens/OnboardingScreen';
import { SplashScreen } from '@/screens/SplashScreen';
import { useAuthStore } from '@/store/authStore';
import { startTodayTracking, useTodayStore } from '@/store/todayStore';

import { AppNavigator } from './AppNavigator';
import { AuthNavigator } from './AuthNavigator';
import { toNavTheme } from './navTheme';

/** Loading and setup are not routes, so they have no title of their own. */
const tabTitle = (options?: { title?: string }, route?: { name: string }) =>
  options?.title ?? route?.name ?? 'LifeOS';

/**
 * Decides which zone of the app to show, purely from auth state:
 *
 *   initializing            → Splash
 *   unauthenticated         → Auth flow
 *   authed, no onboarding   → Onboarding
 *   authed, onboarded       → App
 *
 * Keeping this a single switch (rather than imperative navigation) means auth
 * changes (sign-in, sign-out, token expiry) re-route the user automatically.
 */
export function RootNavigator() {
  const theme = useTheme();
  const status = useAuthStore((s) => s.status);
  const onboardingComplete = useAuthStore((s) => s.profile?.onboardingComplete ?? false);

  useBootstrapData();
  useForegroundSync();
  useReminderSync();
  useAppBadge();
  // Records that the app was here today: the column that exists for days
  // nothing else does. See useRecordAppOpen.
  useRecordAppOpen(useTodayStore((s) => s.date));
  // Which screens, for how long: the usage log. See useScreenTracking.
  const screens = useScreenTracking();

  // Track local day / time-of-day boundaries app-wide so "today" can never go
  // stale while the app stays open (see todayStore).
  useEffect(() => startTodayTracking(), []);

  /**
   * Whether this session has already reached the app.
   *
   * Swapping zones unmounts everything below it, and unmounting is total: every
   * screen's local state goes, including a composer the user is part-way
   * through typing into.
   *
   * `onboardingComplete` reads `profile?.onboardingComplete ?? false`, so it
   * silently becomes false whenever `profile` is momentarily absent, and it
   * can be. `hydrateFromSession` re-runs on Supabase auth events (a token
   * refresh among them) and, if the profile fetch fails while nothing is
   * cached, it lands on `status: 'authenticated'` with a null profile. The zone
   * switch then reads that as "not onboarded", tears the whole app down and
   * puts up onboarding, for as long as the blip lasts.
   *
   * A signed-in user who has already onboarded does not stop being onboarded
   * because one request failed. So the app zone is sticky: only an actual
   * change of auth status can leave it.
   */
  const enteredApp = useRef(false);
  useEffect(() => {
    if (status === 'unauthenticated') enteredApp.current = false;
    else if (status === 'authenticated' && onboardingComplete) enteredApp.current = true;
  }, [status, onboardingComplete]);

  function renderZone() {
    if (status === 'initializing') return <SplashScreen />;
    if (status === 'unauthenticated') return <AuthNavigator />;
    if (!onboardingComplete && !enteredApp.current) return <OnboardingScreen />;
    return <AppNavigator />;
  }

  return (
    <NavigationContainer
      ref={screens.ref}
      theme={toNavTheme(theme)}
      documentTitle={{ formatter: tabTitle }}
      onReady={screens.onReady}
      onStateChange={screens.onStateChange}
    >
      {renderZone()}
    </NavigationContainer>
  );
}
