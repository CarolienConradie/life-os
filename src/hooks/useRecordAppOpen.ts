import { useEffect } from 'react';
import { AppState, type AppStateStatus, Platform } from 'react-native';

import { useAppDayStore } from '@/store/appDayStore';
import { useAuthStore } from '@/store/authStore';

/** What a person does to a page and a page never does to itself. Moving the
 *  mouse is left out: a browser can send that by itself when a page redraws
 *  under a still pointer, which is what midnight does to this one. */
const INPUTS = ['pointerdown', 'keydown', 'wheel'] as const;

const record = () => useAppDayStore.getState().recordOpen();

/** Calls `onInput` at the first click, key or scroll, then stops listening. */
function onFirstInput(onInput: () => void): () => void {
  const options = { capture: true, passive: true };
  const stop = () => INPUTS.forEach((type) => document.removeEventListener(type, heard, options));
  const heard = () => {
    stop();
    onInput();
  };
  INPUTS.forEach((type) => document.addEventListener(type, heard, options));
  return stop;
}

/**
 * Records that someone had the app open today.
 *
 * The one column in the dataset that exists for days nothing else does. Every
 * adherence rate in the app treats a day with nothing recorded as a day the
 * thing did not happen; this is what makes that readable, because "I was not
 * here at all" and "I was here and did not do it" are different observations
 * and nothing else in the schema can tell them apart.
 *
 * So it has to be the person who was here, not the tab. Three things count:
 *
 *   • opening the app, unless the browser opened it behind another tab
 *   • `AppState` 'active': coming back to it
 *   • the first click, key or scroll of a day that began with the app open
 *
 * Midnight itself does not. It used to, and a tab left open on a laptop marked
 * every day as used at 00:00, including whole days away.
 *
 * The store writes at most once per day, so this is cheap to call often: later
 * calls only move `lastOpenAt` locally.
 */
export function useRecordAppOpen(today: string) {
  const authenticated = useAuthStore((s) => s.status) === 'authenticated';

  useEffect(() => {
    if (!authenticated) return;
    if (AppState.currentState !== 'background') record();
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') record();
    });
    return () => sub.remove();
  }, [authenticated]);

  useEffect(() => {
    if (!authenticated) return;
    if (Platform.OS === 'web') return onFirstInput(record);
    // A phone locks itself when nobody is using it, so an app still in front
    // at midnight is in use.
    if (AppState.currentState === 'active') record();
    return undefined;
    // `today` is a dependency on purpose: each day waits for its own sign of
    // someone being here.
  }, [authenticated, today]);
}
