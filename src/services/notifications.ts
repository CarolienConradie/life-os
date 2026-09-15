import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

/**
 * Low-level local-notification engine. Knows how to request permission, manage
 * the Android channel, and schedule / cancel repeating reminders by a stable
 * identifier. It has no domain knowledge — `reminderScheduler.ts` decides *what*
 * to schedule; this module just does it.
 *
 * Everything is best-effort and fails silently — reminders are an enhancement,
 * never a blocker. Local notifications are limited in Expo Go (especially
 * Android); a development/production build delivers them fully.
 */
const CHANNEL_ID = 'lifeos-reminders';

let handlerConfigured = false;

export type PermissionStatus = 'granted' | 'denied' | 'undetermined';

export interface ReminderContent {
  title: string;
  body: string;
}

export const notifications = {
  /**
   * Whether this platform can schedule local notifications at all. expo-notifications
   * has no scheduling on web, so on the PWA every call below would fail — silently,
   * by design — while the settings screen offered reminders that could never fire.
   */
  isSupported(): boolean {
    return Platform.OS !== 'web';
  },

  /** Install the foreground handler once. Safe to call repeatedly. */
  configure() {
    if (handlerConfigured) return;
    handlerConfigured = true;
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
  },

  async getPermissionStatus(): Promise<PermissionStatus> {
    try {
      const current = await Notifications.getPermissionsAsync();
      if (current.granted) return 'granted';
      return current.canAskAgain ? 'undetermined' : 'denied';
    } catch {
      return 'denied';
    }
  },

  /** Requests permission (if it can) and returns whether it's granted. */
  async ensurePermission(): Promise<boolean> {
    try {
      const current = await Notifications.getPermissionsAsync();
      if (current.granted) return true;
      if (!current.canAskAgain) return false;
      const requested = await Notifications.requestPermissionsAsync();
      return requested.granted;
    } catch {
      return false;
    }
  },

  async ensureAndroidChannel() {
    if (Platform.OS !== 'android') return;
    try {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Reminders',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    } catch {
      /* ignore */
    }
  },

  async cancel(id: string) {
    try {
      await Notifications.cancelScheduledNotificationAsync(id);
    } catch {
      /* nothing scheduled */
    }
  },

  /** Cancel every reminder this app has scheduled. */
  async cancelAll() {
    try {
      await Notifications.cancelAllScheduledNotificationsAsync();
    } catch {
      /* ignore */
    }
  },

  /** Schedule a one-shot reminder at a specific date/time (no repeat). */
  async scheduleAt(id: string, date: Date, content: ReminderContent) {
    if (date.getTime() <= Date.now()) return; // never schedule in the past
    try {
      await Notifications.scheduleNotificationAsync({
        identifier: id,
        content,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date,
          channelId: CHANNEL_ID,
        },
      });
    } catch {
      /* ignore */
    }
  },

  /** Schedule a daily repeating reminder. */
  async scheduleDaily(id: string, hour: number, minute: number, content: ReminderContent) {
    try {
      await Notifications.scheduleNotificationAsync({
        identifier: id,
        content,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour,
          minute,
          channelId: CHANNEL_ID,
        },
      });
    } catch {
      /* ignore */
    }
  },

  /** Schedule a weekly repeating reminder. `jsWeekday` is 0=Sun..6=Sat. */
  async scheduleWeekly(
    id: string,
    jsWeekday: number,
    hour: number,
    minute: number,
    content: ReminderContent,
  ) {
    try {
      await Notifications.scheduleNotificationAsync({
        identifier: id,
        content,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday: (((jsWeekday % 7) + 7) % 7) + 1, // Expo: 1=Sun..7=Sat
          hour,
          minute,
          channelId: CHANNEL_ID,
        },
      });
    } catch {
      /* ignore */
    }
  },
};
