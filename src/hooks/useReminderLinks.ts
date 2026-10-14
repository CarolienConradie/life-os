import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import type { AppStackParamList } from '@/navigation/types';
import { reminderLink } from '@/utils/reminderLink';

/**
 * Opens what a tapped reminder points at — a routine's player — on the web app.
 *
 * Two ways in. A tap that opens the app cold arrives with the link in the
 * address bar; it is read once and cleared, so a reload doesn't reopen the
 * routine. A tap while the app is already open is handed over by the service
 * worker as a message (`public/sw.js`), because loading the page again would
 * throw away whatever was on screen.
 *
 * Mounted inside the app's tabs, so it only acts once the person is signed in
 * and the routine's screen exists to navigate to.
 */
export function useReminderLinks() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const open = (url: string) => {
      const link = reminderLink(url);
      if (link) navigation.navigate('RoutinePlayer', { routineId: link.routineId });
    };

    if (reminderLink(window.location.href)) {
      open(window.location.href);
      window.history.replaceState(null, '', window.location.pathname);
    }

    const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
    if (!sw) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; url?: unknown } | null;
      if (data?.type === 'lifeos:open' && typeof data.url === 'string') open(data.url);
    };
    sw.addEventListener('message', onMessage);
    return () => sw.removeEventListener('message', onMessage);
  }, [navigation]);
}
