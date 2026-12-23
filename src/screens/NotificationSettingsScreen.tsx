import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { Divider } from '@/components/Divider';
import { IconButton } from '@/components/IconButton';
import { Pressable } from '@/components/Pressable';
import { Screen } from '@/components/Screen';
import { Switch } from '@/components/Switch';
import { Text } from '@/components/Text';
import { REMINDER_TIME_PRESETS } from '@/constants/reminders';
import { radius, spacing } from '@/constants/theme';
import { canBadge } from '@/hooks/useAppBadge';
import { useTheme } from '@/hooks/useTheme';
import { notifications, type PermissionStatus, reminderScheduler } from '@/services';
import { pushService, type PushState } from '@/services/pushService';
import { captureException } from '@/services/sentry';
import { useAuthStore } from '@/store/authStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useSettingsStore } from '@/store/settingsStore';
import { formatClock } from '@/utils';

export function NotificationSettingsScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const prefs = useSettingsStore((s) => s.reminders);
  const setReminders = useSettingsStore((s) => s.setReminders);
  const checkIns = useMoodCheckInStore((s) => s.checkIns);
  const reflections = useReflectionStore((s) => s.reflections);

  const [perm, setPerm] = useState<PermissionStatus>('undetermined');
  const native = notifications.isSupported();
  const badgeable = canBadge();
  const signedIn = useAuthStore((s) => !!s.session);

  useEffect(() => {
    if (native) void notifications.getPermissionStatus().then(setPerm);
  }, [native]);

  async function toggleMaster(value: boolean) {
    if (value && native) {
      const granted = await notifications.ensurePermission();
      setPerm(granted ? 'granted' : await notifications.getPermissionStatus());
    }
    setReminders({ enabled: value });
  }

  const checkinTime = reminderScheduler.resolveCheckinTime(prefs, checkIns);
  const reflectionTime = reminderScheduler.resolveReflectionTime(prefs, reflections);
  const showPermissionWarning = native && prefs.enabled && perm !== 'granted';

  const header = (
    <View style={styles.header}>
      <IconButton
        icon="chevron-back"
        onPress={() => navigation.goBack()}
        accessibilityLabel="Go back"
      />
      <Text variant="title" heading={1} style={{ flex: 1 }}>
        Reminders
      </Text>
      <View style={{ width: 40 }} />
    </View>
  );

  return (
    <Screen scroll>
      {header}

      <Text variant="body" color="textMuted" style={styles.intro}>
        Turn on only the ones you would act on.
      </Text>

      {/* The web app: reminders arrive by push, browser by browser. The
          switches below are the account's and apply to every device. */}
      {!native && (
        <ThisDevice
          signedIn={signedIn}
          onTurnedOn={() => {
            if (!prefs.enabled) setReminders({ enabled: true });
          }}
        />
      )}

      {/* Master */}
      <Card padding={16} style={styles.card}>
        <View style={styles.masterRow}>
          <View style={[styles.icon, { backgroundColor: theme.colors.accentSoft }]}>
            <Ionicons name="notifications-outline" size={18} color={theme.colors.accentDeep} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">All reminders</Text>
            <Text variant="caption" color="textMuted">
              Turns every reminder on or off
            </Text>
          </View>
          <Switch
            accessibilityLabel="All reminders"
            value={prefs.enabled}
            onValueChange={toggleMaster}
          />
        </View>

        {showPermissionWarning && (
          <Pressable
            accessibilityRole="button"
            onPress={() => Linking.openSettings()}
            style={[styles.warning, { backgroundColor: theme.colors.warningSoft }]}
          >
            <Ionicons name="alert-circle-outline" size={16} color={theme.colors.warning} />
            <Text variant="caption" color="textSecondary" style={{ flex: 1 }}>
              Notifications are turned off for LifeOS. Tap to enable them in system settings.
            </Text>
          </Pressable>
        )}
      </Card>

      {/* The app-icon count: where this browser can show one. Not a reminder,
          and so not behind the master switch. */}
      {badgeable && (
        <Card padding={16} style={styles.card}>
          <View style={styles.masterRow}>
            <View style={[styles.icon, { backgroundColor: theme.colors.backgroundDim }]}>
              <Ionicons name="ellipse-outline" size={18} color={theme.colors.accentDeep} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">Count on the app icon</Text>
              <Text variant="caption" color="textMuted">
                Habits still to do today, on the installed app’s icon. Gone at zero.
              </Text>
            </View>
            <Switch
              value={prefs.badge}
              onValueChange={(v) => setReminders({ badge: v })}
              accessibilityLabel="Count on the app icon"
            />
          </View>
        </Card>
      )}

      {prefs.enabled && (
        <>
          <ReminderCategory
            icon="mail-outline"
            title="One message a day"
            subtitle="What’s due and today’s routines, together. No separate reminders for them"
            enabled={prefs.daily}
            onToggle={(v) => setReminders({ daily: v })}
            time={prefs.daily ? prefs.taskTime : undefined}
            onPickTime={(t) => setReminders({ taskTime: t })}
          />

          {prefs.daily ? (
            <>
              <Text variant="label" color="textMuted" style={styles.sectionLabel}>
                What it tells you
              </Text>

              <ReminderCategory
                icon="checkmark-circle-outline"
                title="Today’s tasks"
                subtitle="What’s due, and what’s waiting from earlier"
                enabled={prefs.tasks}
                onToggle={(v) => setReminders({ tasks: v })}
              />
              <ReminderCategory
                icon="time-outline"
                title="Routines"
                subtitle="The day’s routines and when they start"
                enabled={prefs.routines}
                onToggle={(v) => setReminders({ routines: v })}
              />
              <Text variant="caption" color="textMuted" style={styles.note}>
                Your check-in and reflection wait for you on Today.
              </Text>
            </>
          ) : (
            <>
              {/* Adaptive */}
              <Card padding={16} style={styles.card}>
                <View style={styles.masterRow}>
                  <View style={[styles.icon, { backgroundColor: theme.colors.backgroundDim }]}>
                    <Ionicons name="time-outline" size={18} color={theme.colors.accentDeep} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong">Adaptive timing</Text>
                    <Text variant="caption" color="textMuted">
                      Learn your check-in & reflection times from when you actually log
                    </Text>
                  </View>
                  <Switch
                    accessibilityLabel="Adaptive timing"
                    value={prefs.adaptive}
                    onValueChange={(v) => setReminders({ adaptive: v })}
                  />
                </View>
              </Card>

              <Text variant="label" color="textMuted" style={styles.sectionLabel}>
                What to be reminded about
              </Text>

              <ReminderCategory
                icon="checkmark-circle-outline"
                title="Today’s tasks"
                subtitle="What’s due, once a day. Quiet when nothing is"
                enabled={prefs.tasks}
                onToggle={(v) => setReminders({ tasks: v })}
                time={prefs.tasks ? prefs.taskTime : undefined}
                onPickTime={(t) => setReminders({ taskTime: t })}
              />
              <ReminderCategory
                icon="time-outline"
                title="Routines"
                subtitle="At each routine’s start, on its days"
                enabled={prefs.routines}
                onToggle={(v) => setReminders({ routines: v })}
              />
              <ReminderCategory
                icon="pulse-outline"
                title="Daily check-in"
                subtitle="A few questions about how you feel"
                enabled={prefs.checkin}
                onToggle={(v) => setReminders({ checkin: v })}
                time={prefs.checkin && !prefs.adaptive ? prefs.checkinTime : undefined}
                onPickTime={(t) => setReminders({ checkinTime: t })}
                adaptiveLabel={
                  prefs.checkin && prefs.adaptive
                    ? `Adapts to you · ~${formatClock(checkinTime)}`
                    : undefined
                }
              />
              <ReminderCategory
                icon="moon-outline"
                title="Daily reflection"
                subtitle="A few lines about how the day went"
                enabled={prefs.reflection}
                onToggle={(v) => setReminders({ reflection: v })}
                time={prefs.reflection && !prefs.adaptive ? prefs.reflectionTime : undefined}
                onPickTime={(t) => setReminders({ reflectionTime: t })}
                adaptiveLabel={
                  prefs.reflection && prefs.adaptive
                    ? `Adapts to you · ~${formatClock(reflectionTime)}`
                    : undefined
                }
              />
            </>
          )}

          <Text variant="label" color="textMuted" style={styles.sectionLabel}>
            Reminders you set yourself
          </Text>

          <ReminderCategory
            icon="alarm-outline"
            title="Task reminders"
            subtitle="At the time on each task you set one for"
            enabled={prefs.taskReminders !== false}
            onToggle={(v) => setReminders({ taskReminders: v })}
          />
          <ReminderCategory
            icon="repeat-outline"
            title="Habits"
            subtitle="Each habit reminds at its own time"
            enabled={prefs.habits}
            onToggle={(v) => setReminders({ habits: v })}
          />
        </>
      )}

      {native && (
        <Text variant="caption" color="textMuted" center style={styles.footer}>
          Local notifications are limited in Expo Go. A development build delivers them fully.
        </Text>
      )}
    </Screen>
  );
}

const DEVICE_WORDS: Record<PushState, { title: string; detail: string }> = {
  on: {
    title: 'Reminders come to this device',
    detail: 'Even with LifeOS closed. Which ones, and when, is set below for all your devices.',
  },
  off: {
    title: 'Get reminders on this device',
    detail: 'Your browser will ask first. They arrive even with LifeOS closed.',
  },
  blocked: {
    title: 'Notifications are blocked here',
    detail:
      'This browser was told not to show notifications from LifeOS. Allow them in its site settings, then come back.',
  },
  'install-first': {
    title: 'Add LifeOS to your Home Screen first',
    detail:
      'On iPhone and iPad, reminders only reach the Home Screen app: tap Share, then “Add to Home Screen”, and open LifeOS from there.',
  },
  unsupported: {
    title: 'This browser can’t receive reminders',
    detail:
      'Use LifeOS from your phone’s Home Screen, or a current Chrome, Edge, Firefox or Safari.',
  },
};

/** Push on this browser: its state in words, and the tap that changes it. */
function ThisDevice({ signedIn, onTurnedOn }: { signedIn: boolean; onTurnedOn: () => void }) {
  const theme = useTheme();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void pushService.state().then(setState);
  }, []);

  if (state === null) return null;
  const words = signedIn
    ? DEVICE_WORDS[state]
    : { title: 'Reminders need an account', detail: 'Sign in, and they can reach your devices.' };
  const canToggle = signedIn && (state === 'on' || state === 'off');

  const toggle = async () => {
    setBusy(true);
    setFailed(false);
    try {
      // Straight from the tap: the browser only asks in answer to one.
      const next = state === 'on' ? await pushService.disable() : await pushService.enable();
      setState(next);
      if (next === 'on') onTurnedOn();
    } catch (err) {
      setFailed(true);
      captureException(err, { where: 'push subscription' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card padding={16} style={styles.card}>
      <View style={styles.masterRow}>
        <View style={[styles.icon, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons
            name={state === 'on' && signedIn ? 'notifications' : 'phone-portrait-outline'}
            size={18}
            color={theme.colors.accentDeep}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{words.title}</Text>
          <Text variant="caption" color="textMuted">
            {words.detail}
          </Text>
        </View>
      </View>
      {canToggle && (
        <Pressable
          onPress={() => void toggle()}
          disabled={busy}
          accessibilityRole="button"
          style={[
            styles.deviceButton,
            {
              backgroundColor: state === 'on' ? theme.colors.backgroundDim : theme.colors.primary,
              opacity: busy ? 0.6 : 1,
            },
          ]}
        >
          <Text
            variant="bodyStrong"
            style={{ color: state === 'on' ? theme.colors.text : theme.colors.onPrimary }}
          >
            {state === 'on' ? 'Stop on this device' : 'Turn on'}
          </Text>
        </Pressable>
      )}
      {failed && (
        <Text variant="caption" color="textSecondary">
          That didn’t work. Check your connection and try again.
        </Text>
      )}
    </Card>
  );
}

function ReminderCategory({
  icon,
  title,
  subtitle,
  enabled,
  onToggle,
  time,
  onPickTime,
  adaptiveLabel,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  enabled: boolean;
  onToggle: (v: boolean) => void;
  time?: string;
  onPickTime?: (t: string) => void;
  adaptiveLabel?: string;
}) {
  const theme = useTheme();
  return (
    <Card padding={16} style={styles.card}>
      <View style={styles.masterRow}>
        <View style={[styles.icon, { backgroundColor: theme.colors.backgroundDim }]}>
          <Ionicons name={icon} size={18} color={theme.colors.textSecondary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{title}</Text>
          <Text variant="caption" color="textMuted">
            {subtitle}
          </Text>
        </View>
        <Switch accessibilityLabel={title} value={enabled} onValueChange={onToggle} />
      </View>

      {adaptiveLabel && (
        <Text variant="caption" color="accentDeep" style={styles.adaptive}>
          {adaptiveLabel}
        </Text>
      )}

      {time && onPickTime && (
        <>
          <Divider spacing={12} />
          <View style={styles.times}>
            {REMINDER_TIME_PRESETS.map((t) => (
              <Chip
                key={t}
                label={formatClock(t)}
                selected={time === t}
                onPress={() => onPickTime(t)}
              />
            ))}
          </View>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  note: { marginTop: spacing.xs, marginLeft: spacing['2xs'] },
  deviceButton: {
    marginTop: spacing.md,
    minHeight: 44,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  intro: { marginBottom: spacing.xl },
  card: { marginBottom: spacing.md },
  masterRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    marginTop: spacing.md,
  },
  sectionLabel: { marginTop: spacing.md, marginBottom: spacing['sm+'], marginLeft: spacing.xs },
  adaptive: { marginTop: spacing.md, marginLeft: spacing['2xs'] },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  footer: { marginTop: spacing['2xl'] },
});
