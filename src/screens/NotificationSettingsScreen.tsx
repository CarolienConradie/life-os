import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Switch, View } from 'react-native';

import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { Divider } from '@/components/Divider';
import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { REMINDER_TIME_PRESETS } from '@/constants/reminders';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { notifications, type PermissionStatus, reminderScheduler } from '@/services';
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

  useEffect(() => {
    void notifications.getPermissionStatus().then(setPerm);
  }, []);

  async function toggleMaster(value: boolean) {
    if (value) {
      const granted = await notifications.ensurePermission();
      setPerm(granted ? 'granted' : await notifications.getPermissionStatus());
    }
    setReminders({ enabled: value });
  }

  const checkinTime = reminderScheduler.resolveCheckinTime(prefs, checkIns);
  const reflectionTime = reminderScheduler.resolveReflectionTime(prefs, reflections);
  const showPermissionWarning = prefs.enabled && perm !== 'granted';

  const header = (
    <View style={styles.header}>
      <IconButton
        icon="chevron-back"
        onPress={() => navigation.goBack()}
        accessibilityLabel="Go back"
      />
      <Text variant="title" style={{ flex: 1 }}>
        Reminders
      </Text>
      <View style={{ width: 40 }} />
    </View>
  );

  // The web app cannot schedule local notifications. Offering the switches
  // anyway looked like reminders were set up when none would ever fire.
  if (!notifications.isSupported()) {
    return (
      <Screen scroll>
        {header}
        <Card padding={16} style={styles.card}>
          <Text variant="bodyStrong">Reminders need the LifeOS app on your phone</Text>
          <Text variant="caption" color="textMuted">
            Browsers can’t schedule notifications for LifeOS, so reminders can’t be set up here.
            Open LifeOS on your phone to turn them on.
          </Text>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen scroll>
      {header}

      <Text variant="body" color="textMuted" style={styles.intro}>
        Gentle nudges, on your terms. Turn on what helps and ignore the rest.
      </Text>

      {/* Master */}
      <Card padding={16} style={styles.card}>
        <View style={styles.masterRow}>
          <View style={[styles.icon, { backgroundColor: theme.colors.accentSoft }]}>
            <Ionicons name="notifications-outline" size={18} color={theme.colors.accentDeep} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">All reminders</Text>
            <Text variant="caption" color="textMuted">
              Master switch for every nudge
            </Text>
          </View>
          <Switch
            value={prefs.enabled}
            onValueChange={toggleMaster}
            trackColor={{ true: theme.colors.accent, false: theme.colors.border }}
            thumbColor={theme.colors.surface}
          />
        </View>

        {showPermissionWarning && (
          <Pressable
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

      {prefs.enabled && (
        <>
          {/* Adaptive */}
          <Card padding={16} style={styles.card}>
            <View style={styles.masterRow}>
              <View style={[styles.icon, { backgroundColor: theme.colors.backgroundDim }]}>
                <Ionicons name="sparkles-outline" size={18} color={theme.colors.accentDeep} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">Adaptive timing</Text>
                <Text variant="caption" color="textMuted">
                  Learn your check-in & reflection times from when you actually log
                </Text>
              </View>
              <Switch
                value={prefs.adaptive}
                onValueChange={(v) => setReminders({ adaptive: v })}
                trackColor={{ true: theme.colors.accent, false: theme.colors.border }}
                thumbColor={theme.colors.surface}
              />
            </View>
          </Card>

          <Text variant="label" color="textMuted" style={styles.sectionLabel}>
            What to be reminded about
          </Text>

          <ReminderCategory
            icon="checkmark-circle-outline"
            title="Tasks"
            subtitle="A daily planning nudge"
            enabled={prefs.tasks}
            onToggle={(v) => setReminders({ tasks: v })}
            time={prefs.tasks ? prefs.taskTime : undefined}
            onPickTime={(t) => setReminders({ taskTime: t })}
          />
          <ReminderCategory
            icon="repeat-outline"
            title="Habits"
            subtitle="Each habit reminds at its own time"
            enabled={prefs.habits}
            onToggle={(v) => setReminders({ habits: v })}
          />
          <ReminderCategory
            icon="time-outline"
            title="Routines"
            subtitle="Timed to each routine’s first step"
            enabled={prefs.routines}
            onToggle={(v) => setReminders({ routines: v })}
          />
          <ReminderCategory
            icon="pulse-outline"
            title="Daily check-in"
            subtitle="How are you, really?"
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
            subtitle="Close the day with intention"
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

      <Text variant="caption" color="textFaint" center style={styles.footer}>
        Local notifications are limited in Expo Go — a development build delivers them fully.
      </Text>
    </Screen>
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
        <Switch
          value={enabled}
          onValueChange={onToggle}
          trackColor={{ true: theme.colors.accent, false: theme.colors.border }}
          thumbColor={theme.colors.surface}
        />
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
