import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React from 'react';
import { Alert, Platform, Share, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Divider } from '@/components/Divider';
import { IconButton } from '@/components/IconButton';
import { Pressable } from '@/components/Pressable';
import { Screen } from '@/components/Screen';
import { SegmentedControl } from '@/components/SegmentedControl';
import { Switch } from '@/components/Switch';
import { Text } from '@/components/Text';
import { TimePicker } from '@/components/TimePicker';
import { config } from '@/constants/config';
import { AI_OFF_IN_DEMO_MESSAGE, IS_DEMO_BUILD } from '@/constants/demo';
import type { ThemeMode } from '@/constants/theme';
import { radius, spacing } from '@/constants/theme';
import { useResearchDataset } from '@/hooks/useResearchDataset';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { exportResearchCSV, exportResearchJSON } from '@/services/researchExport';
import { cache, StorageKeys } from '@/services/storage';
import { syncEngine } from '@/services/syncEngine';
import { unsyncedCount } from '@/services/syncQueue';
import { useAppDayStore } from '@/store/appDayStore';
import { useAuthStore } from '@/store/authStore';
import { currentUserId } from '@/store/currentUser';
import { useDailyStateStore } from '@/store/dailyStateStore';
import { useDayContextStore } from '@/store/dayContextStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useHealthStore } from '@/store/healthStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRitualSkipStore } from '@/store/ritualSkipStore';
import { useRoutinesStore } from '@/store/routinesStore';
import {
  ALL_MODULES,
  type CelebrationIntensity,
  useSettingsStore,
  type WeekStartDay,
} from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import { addDays, formatDate, minutesOfDay, timeOfMinutes, todayISO } from '@/utils';
import { resetDemo } from '@/utils/activateDemo';
import { confirmDialog } from '@/utils/confirm';
import { signOutConfirmation } from '@/utils/signOutConfirmation';

type Nav = NativeStackNavigationProp<AppStackParamList>;

/** Length of a "go easy on me" window: a week, so it covers a bad patch
 *  without becoming a setting the user forgets is on. */
const GRACE_DAYS = 7;

/** How long sign-out waits for queued changes to sync before asking. */
const SIGN_OUT_FLUSH_MS = 3_000;

export function SettingsScreen() {
  const theme = useTheme();
  // A year of daily rows: the whole baseline, plus room for it to grow.
  const research = useResearchDataset(365);
  const navigation = useNavigation<Nav>();
  const settings = useSettingsStore();
  const graceActive = settings.graceUntil != null && todayISO() <= settings.graceUntil;
  const signOut = useAuthStore((s) => s.signOut);

  async function confirmSignOut() {
    const uid = currentUserId();
    // Give queued changes one chance to land first, but don't hold the dialog
    // hostage to a slow or absent network.
    if (uid) {
      await Promise.race([
        syncEngine.flush(uid, true).catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, SIGN_OUT_FLUSH_MS)),
      ]);
    }
    const ok = await confirmDialog({
      title: 'Sign out',
      ...signOutConfirmation(unsyncedCount(uid)),
      destructive: true,
    });
    if (ok) void signOut();
  }

  async function exportData() {
    const bundle = {
      exportedAt: new Date().toISOString(),
      version: 1,
      settings: {
        themeMode: settings.themeMode,
        hapticsEnabled: settings.hapticsEnabled,
        enabledModules: settings.enabledModules,
        dateTimePrefs: settings.dateTimePrefs,
        reminders: settings.reminders,
        feedback: settings.feedback,
        customTaskCategories: settings.customTaskCategories,
        customHabitCategories: settings.customHabitCategories,
        customRoutineTypes: settings.customRoutineTypes,
        dashboardSections: settings.dashboardSections,
      },
      tasks: useTasksStore.getState().tasks,
      habits: useHabitsStore.getState().habits,
      routines: useRoutinesStore.getState().routines,
      morningEntries: useMorningStore.getState().entries,
      reflections: useReflectionStore.getState().reflections,
      moodCheckIns: useMoodCheckInStore.getState().checkIns,
      dailyState: useDailyStateStore.getState().entries,
      dayContext: useDayContextStore.getState().items,
      ritualSkips: useRitualSkipStore.getState().skips,
      appDays: useAppDayStore.getState().days,
      health: useHealthStore.getState().days,
    };
    const json = JSON.stringify(bundle, null, 2);
    if (Platform.OS === 'web') {
      // Trigger a download in the browser.
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lifeos-export-${todayISO()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      return;
    }
    try {
      await Share.share({ message: json, title: 'LifeOS export' });
    } catch {
      /* user cancelled */
    }
  }

  async function applyImport(bundle: Record<string, unknown>) {
    // Write each slice into its cache key. The stores will re-hydrate from
    // cache on next load, so a page reload picks up everything cleanly.
    const write = async (key: keyof typeof StorageKeys, value: unknown) => {
      if (value == null) return;
      await cache.set(StorageKeys[key], value);
    };
    await write('tasks', bundle.tasks);
    await write('habits', bundle.habits);
    await write('routines', bundle.routines);
    // A bundle exported before the Goals, Values, Cycle, Wellness, Shopping and
    // Medication modules were removed still carries their keys. They are read
    // past rather than rejected: the rest of the export is still importable, and
    // refusing the whole file over data no screen can show would be worse.
    await write('morning', bundle.morningEntries);
    await write('reflections', bundle.reflections);
    await write('moodCheckIns', bundle.moodCheckIns);
    await write('dailyState', bundle.dailyState);
    await write('dayContext', bundle.dayContext);
    await write('ritualSkips', bundle.ritualSkips);
    await write('appDays', bundle.appDays);
    await write('health', bundle.health);
    if (bundle.settings && typeof bundle.settings === 'object') {
      await cache.set(StorageKeys.settings, bundle.settings);
    }
    if (Platform.OS === 'web') {
      window.location.reload();
    } else {
      Alert.alert('Import complete', 'Restart the app to see your imported data.');
    }
  }

  function importData() {
    if (Platform.OS !== 'web') {
      Alert.alert(
        'Import on device',
        'File-picker import is only wired up on web for now. Use the web app to restore an export.',
      );
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const bundle = JSON.parse(text);
        if (!bundle || typeof bundle !== 'object') throw new Error('Invalid file');

        const ok = await confirmDialog({
          title: 'Replace all data?',
          message: 'Everything here is replaced with what is in this file. This can’t be undone.',
          confirmLabel: 'Replace',
          destructive: true,
        });
        if (!ok) return;
        await applyImport(bundle);
      } catch (err) {
        window.alert(`Import failed: ${(err as Error).message}`);
      }
    };
    input.click();
  }

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          onPress={() => navigation.goBack()}
          accessibilityLabel="Go back"
        />
        <Text variant="title" heading={1}>
          Settings
        </Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Appearance */}
      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        Appearance
      </Text>
      <Card padding={16} style={styles.card}>
        <Text variant="bodyStrong" style={styles.cardTitle}>
          Theme
        </Text>
        <SegmentedControl<ThemeMode>
          value={settings.themeMode}
          onChange={(mode) => settings.set({ themeMode: mode })}
          segments={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
      </Card>
      <Card padding={4} style={[styles.card, { marginTop: spacing.sm }]}>
        <ToggleRow
          icon="tablet-portrait-outline"
          title="E-ink preview"
          subtitle="See LifeOS as on a black-and-white e-ink planner: greyscale, larger type, no motion. Overrides the theme, on this device only."
          value={settings.einkPreview}
          onValueChange={(v) => settings.set({ einkPreview: v })}
        />
      </Card>

      {/* Pace */}
      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        Pace
      </Text>
      <Card padding={4} style={styles.card}>
        <ToggleRow
          icon="leaf-outline"
          title="Go easy on me"
          subtitle={
            graceActive
              ? `Streaks are forgiven through ${formatDate(settings.graceUntil!)}`
              : 'Forgive missed days for a week, without losing your streaks'
          }
          value={graceActive}
          onValueChange={(v) =>
            settings.set(
              v
                ? { graceFrom: todayISO(), graceUntil: addDays(todayISO(), GRACE_DAYS - 1) }
                : { graceFrom: undefined, graceUntil: undefined },
            )
          }
        />
      </Card>

      {/* Analytics */}
      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        Analytics
      </Text>
      {IS_DEMO_BUILD ? (
        // The public demo has no account and no backend, so neither of the
        // switches below could do anything here. Say so, rather than offer them.
        <Card padding={16} style={styles.card}>
          <Text variant="caption" color="textMuted">
            {AI_OFF_IN_DEMO_MESSAGE}
          </Text>
        </Card>
      ) : (
        <AnalyticsSettings />
      )}

      {/* Feedback */}
      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        Feedback
      </Text>
      <Card padding={4} style={styles.card}>
        <ToggleRow
          icon="phone-portrait-outline"
          title="Haptic feedback"
          subtitle="Subtle taps as you interact"
          value={settings.hapticsEnabled}
          onValueChange={(v) => settings.set({ hapticsEnabled: v })}
        />
        <Divider />
        <ToggleRow
          icon="musical-notes-outline"
          title="Sounds"
          subtitle="Audio cues on completion"
          value={settings.feedback.sounds}
          onValueChange={(v) => settings.setFeedback({ sounds: v })}
        />
        <Divider />
        <ToggleRow
          icon="sparkles-outline"
          title="Animations"
          subtitle="Visual celebrations and transitions"
          value={settings.feedback.animations}
          onValueChange={(v) => settings.setFeedback({ animations: v })}
        />
      </Card>
      <Card padding={16} style={[styles.card, { marginTop: spacing.sm }]}>
        <Text variant="bodyStrong" style={styles.cardTitle}>
          Celebrations
        </Text>
        <SegmentedControl<CelebrationIntensity>
          value={settings.feedback.celebrationIntensity}
          onChange={(v) => settings.setFeedback({ celebrationIntensity: v })}
          segments={[
            { value: 'off', label: 'Off' },
            { value: 'subtle', label: 'Subtle' },
            { value: 'full', label: 'Full' },
          ]}
        />
        <Text variant="caption" color="textMuted" style={{ marginTop: spacing.sm }}>
          {settings.feedback.celebrationIntensity === 'off'
            ? 'Nothing moves on milestones'
            : settings.feedback.celebrationIntensity === 'subtle'
              ? 'A small animation on milestones'
              : 'Confetti and celebratory effects'}
        </Text>
      </Card>

      {/* Modules */}
      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        Modules
      </Text>
      <Card padding={4} style={styles.card}>
        {ALL_MODULES.map((mod, i) => (
          <React.Fragment key={mod.id}>
            {i > 0 && <Divider />}
            <ModuleRow
              icon={mod.icon as keyof typeof Ionicons.glyphMap}
              title={mod.label}
              enabled={settings.enabledModules.includes(mod.id)}
              onToggle={() => settings.toggleModule(mod.id)}
            />
          </React.Fragment>
        ))}
      </Card>

      {/* Date & Time */}
      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        Date & time
      </Text>
      <Card padding={16} style={styles.card}>
        <Text variant="bodyStrong" style={styles.cardTitle}>
          Week starts on
        </Text>
        <SegmentedControl
          value={String(settings.dateTimePrefs.weekStartDay)}
          onChange={(v) => settings.setDateTimePrefs({ weekStartDay: Number(v) as WeekStartDay })}
          segments={[
            { value: '0', label: 'Sunday' },
            { value: '1', label: 'Monday' },
            { value: '6', label: 'Saturday' },
          ]}
        />
      </Card>
      <Card padding={4} style={[styles.card, { marginTop: spacing.sm }]}>
        <ToggleRow
          icon="time-outline"
          title="24-hour time"
          subtitle="Use 14:00 instead of 2:00 PM"
          value={settings.dateTimePrefs.use24Hour}
          onValueChange={(v) => settings.setDateTimePrefs({ use24Hour: v })}
        />
      </Card>

      <Card padding={16} style={[styles.card, { marginTop: spacing.sm }]}>
        <Text variant="bodyStrong" style={styles.cardTitle}>
          Planning hours
        </Text>
        <Text variant="caption" color="textMuted" style={{ marginBottom: spacing.md }}>
          The window Plan treats as your day. It sets the free time you have left and where
          auto-schedule places tasks.
        </Text>
        <View style={styles.planHours}>
          <TimePicker
            label="Start"
            allowClear={false}
            value={timeOfMinutes(settings.dateTimePrefs.dayStartMinutes)}
            onChange={(v) => {
              const start = minutesOfDay(v);
              if (start === null) return;
              // Keep the window valid in one move: a start at or past the end
              // would make every day read as zero free time.
              const end = settings.dateTimePrefs.dayEndMinutes;
              settings.setDateTimePrefs({
                dayStartMinutes: start,
                ...(start >= end ? { dayEndMinutes: Math.min(24 * 60, start + 60) } : {}),
              });
            }}
          />
          <Text variant="caption" color="textMuted">
            to
          </Text>
          <TimePicker
            label="End"
            allowClear={false}
            value={timeOfMinutes(settings.dateTimePrefs.dayEndMinutes)}
            onChange={(v) => {
              const end = minutesOfDay(v);
              if (end === null) return;
              const start = settings.dateTimePrefs.dayStartMinutes;
              settings.setDateTimePrefs({
                dayEndMinutes: end,
                ...(end <= start ? { dayStartMinutes: Math.max(0, end - 60) } : {}),
              });
            }}
          />
        </View>
      </Card>

      {/* Notifications */}
      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        Notifications
      </Text>
      <Card padding={4} style={styles.card}>
        <Pressable
          accessibilityRole="button"
          style={styles.toggleRow}
          onPress={() => navigation.navigate('NotificationSettings')}
        >
          <View style={[styles.toggleIcon, { backgroundColor: theme.colors.backgroundDim }]}>
            <Ionicons name="notifications-outline" size={18} color={theme.colors.textSecondary} />
          </View>
          <View style={styles.toggleText}>
            <Text variant="bodyStrong">Reminders</Text>
            <Text variant="caption" color="textMuted">
              {!settings.reminders.enabled
                ? 'Off'
                : settings.reminders.daily
                  ? 'One message a day'
                  : 'On · tasks, habits, routines & more'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </Pressable>
      </Card>

      {/* Health: nothing to connect to in the public demo, which has no account. */}
      {!IS_DEMO_BUILD && (
        <>
          <Text variant="label" color="textMuted" style={styles.sectionLabel}>
            Health
          </Text>
          <Card padding={4} style={styles.card}>
            <Pressable
              accessibilityRole="button"
              style={styles.toggleRow}
              onPress={() => navigation.navigate('HealthSettings')}
            >
              <View style={[styles.toggleIcon, { backgroundColor: theme.colors.backgroundDim }]}>
                <Ionicons name="heart-outline" size={18} color={theme.colors.textSecondary} />
              </View>
              <View style={styles.toggleText}>
                <Text variant="bodyStrong">Apple Health</Text>
                <Text variant="caption" color="textMuted">
                  Sleep, steps and heart rate from your iPhone and watch
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>
          </Card>
        </>
      )}

      {/* Data */}
      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        Data
      </Text>
      <Card padding={4} style={styles.card}>
        <Pressable
          style={styles.toggleRow}
          onPress={exportData}
          accessibilityRole="button"
          accessibilityLabel="Export all your data as JSON"
        >
          <View style={[styles.toggleIcon, { backgroundColor: theme.colors.backgroundDim }]}>
            <Ionicons name="download-outline" size={18} color={theme.colors.textSecondary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Export data</Text>
            <Text variant="caption" color="textMuted">
              A JSON snapshot of everything you've saved
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </Pressable>
        <Divider />
        <Pressable
          style={styles.toggleRow}
          onPress={() => void exportResearchCSV(research.input)}
          accessibilityRole="button"
          accessibilityLabel="Export the research dataset as CSV"
        >
          <View style={[styles.toggleIcon, { backgroundColor: theme.colors.backgroundDim }]}>
            <Ionicons name="grid-outline" size={18} color={theme.colors.textSecondary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Research dataset · CSV</Text>
            <Text variant="caption" color="textMuted">
              One row per day, ready for pandas
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </Pressable>
        <Divider />
        <Pressable
          style={styles.toggleRow}
          onPress={() => void exportResearchJSON(research.input)}
          accessibilityRole="button"
          accessibilityLabel="Export the research dataset as JSON"
        >
          <View style={[styles.toggleIcon, { backgroundColor: theme.colors.backgroundDim }]}>
            <Ionicons name="code-outline" size={18} color={theme.colors.textSecondary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Research dataset · JSON</Text>
            <Text variant="caption" color="textMuted">
              Same rows, with the column list and caveats attached
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </Pressable>
        <Divider />
        <Pressable
          style={styles.toggleRow}
          onPress={importData}
          accessibilityRole="button"
          accessibilityLabel="Import data from a previous export"
        >
          <View style={[styles.toggleIcon, { backgroundColor: theme.colors.backgroundDim }]}>
            <Ionicons name="cloud-upload-outline" size={18} color={theme.colors.textSecondary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Import data</Text>
            <Text variant="caption" color="textMuted">
              Restore from a previous export (replaces local data)
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </Pressable>
      </Card>

      {/* About */}
      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        About
      </Text>
      <Card padding={16} style={styles.card}>
        <View style={styles.aboutRow}>
          <View style={[styles.mark, { borderColor: theme.colors.accent }]}>
            <View style={[styles.dot, { backgroundColor: theme.colors.accent }]} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{config.app.name}</Text>
            <Text variant="caption" color="textMuted">
              {config.app.tagline}
            </Text>
          </View>
          <Text variant="caption" color="textMuted">
            v1.0.0
          </Text>
        </View>
      </Card>

      {IS_DEMO_BUILD ? (
        // No account to leave in the demo build, and no sign-in screen to leave
        // it for: the nearest thing is starting the demo over.
        <Button
          label="Reset demo"
          variant="secondary"
          icon="refresh-outline"
          onPress={resetDemo}
          style={styles.signOut}
          testID="settings-reset-demo"
        />
      ) : (
        <Button
          label="Sign out"
          variant="danger"
          icon="log-out-outline"
          onPress={confirmSignOut}
          style={styles.signOut}
        />
      )}
    </Screen>
  );
}

/** The language-model and usage-log switches: the app's only, as neither has
 *  anything to act on in the public demo build. */
function AnalyticsSettings() {
  const settings = useSettingsStore();
  return (
    <>
      <Card padding={4} style={styles.card}>
        <ToggleRow
          icon="chatbubble-ellipses-outline"
          title="Plain-language summaries"
          subtitle="Have a language model word your findings"
          value={settings.plainLanguageSummaries}
          onValueChange={(v) => settings.set({ plainLanguageSummaries: v })}
        />
      </Card>
      <Card padding={16} style={[styles.card, { marginTop: spacing.sm }]}>
        {/* Spelled out rather than reduced to "AI features". This is the only
              thing in LifeOS that sends anything anywhere but your own account,
              and what exactly leaves is the part worth being precise about. */}
        <Text variant="caption" color="textMuted">
          Off by default. When on, Analytics sends the sentences it has already computed (the ones
          printed on the page) to a language model, and shows the paragraph it writes back above
          them. Your check-ins, tasks, routines and dates never leave the app; there is nothing in
          the request for a model to analyse, only wording to tidy. Anything it writes that
          introduces a figure, gives advice or claims one thing explains another is thrown away
          rather than shown, and the computed sentences stay on the page either way.
        </Text>
      </Card>
      {/* Its own card: the note above is about summaries, and is wrong for this. */}
      <Card padding={4} style={[styles.card, { marginTop: spacing.sm }]}>
        <ToggleRow
          icon="footsteps-outline"
          title="Record how I use LifeOS"
          subtitle="Screens and a few taps, to your own account. Never what you write"
          value={settings.usageLogging}
          onValueChange={(v) => settings.set({ usageLogging: v })}
        />
      </Card>
    </>
  );
}

function ToggleRow({
  icon,
  title,
  subtitle,
  value,
  onValueChange,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.toggleRow}>
      <View style={[styles.toggleIcon, { backgroundColor: theme.colors.backgroundDim }]}>
        <Ionicons name={icon} size={18} color={theme.colors.textSecondary} />
      </View>
      <View style={styles.toggleText}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="caption" color="textMuted">
          {subtitle}
        </Text>
      </View>
      <Switch accessibilityLabel={title} value={value} onValueChange={onValueChange} />
    </View>
  );
}

function ModuleRow({
  icon,
  title,
  enabled,
  onToggle,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  enabled: boolean;
  onToggle: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.toggleRow}>
      <View style={[styles.toggleIcon, { backgroundColor: theme.colors.backgroundDim }]}>
        <Ionicons
          name={icon}
          size={18}
          color={enabled ? theme.colors.accentDeep : theme.colors.textFaint}
        />
      </View>
      <View style={styles.toggleText}>
        <Text variant="bodyStrong" color={enabled ? 'text' : 'textMuted'}>
          {title}
        </Text>
      </View>
      <Switch accessibilityLabel={title} value={enabled} onValueChange={onToggle} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  sectionLabel: { marginTop: spacing.xl, marginBottom: spacing['sm+'], marginLeft: spacing.xs },
  planHours: { flexDirection: 'row', alignItems: 'center', gap: spacing['sm+'] },
  card: { gap: 0 },
  cardTitle: { marginBottom: spacing['sm+'] },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  toggleIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleText: { flex: 1, gap: spacing['2xs'] },
  aboutRow: { flexDirection: 'row', alignItems: 'center', gap: spacing['md+'] },
  mark: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 14, height: 14, borderRadius: radius.full },
  signOut: { marginTop: spacing['3xl'] },
});
