import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { ProgressBar } from '@/components/ProgressBar';
import { SelectableCard } from '@/components/SelectableCard';
import { Text } from '@/components/Text';
import { FOCUS_AREAS, ROUTINE_TIMES, WELLNESS_PRIORITIES } from '@/constants/options';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useAuthStore } from '@/store/authStore';
import { ALL_MODULES, type AppModule, useSettingsStore } from '@/store/settingsStore';
import type { FocusArea, TimeOfDay, WellnessPriority } from '@/types';
import { haptic } from '@/utils/haptics';

type StepId = 'focus' | 'times' | 'habits' | 'wellness' | 'modules';

const STEPS: { id: StepId; title: string; subtitle: string }[] = [
  {
    id: 'focus',
    title: 'Where do you want\nto invest?',
    subtitle: "Choose the areas of life you'd like LifeOS to help you tend.",
  },
  {
    id: 'times',
    title: 'When does your\nday have shape?',
    subtitle: "Pick the moments you'd like to anchor routines around.",
  },
  {
    id: 'habits',
    title: 'How many habits\nfeel sustainable?',
    subtitle: 'A gentle daily target. You can always change this later.',
  },
  {
    id: 'wellness',
    title: 'What does wellbeing\nmean to you?',
    subtitle: "We'll keep these front of mind in your check-ins.",
  },
  {
    id: 'modules',
    title: 'What would you\nlike to use?',
    subtitle: 'Turn on the features that feel useful. You can change this anytime in Settings.',
  },
];

export function OnboardingScreen() {
  const theme = useTheme();
  const profile = useAuthStore((s) => s.profile);
  const completeOnboarding = useAuthStore((s) => s.completeOnboarding);
  const busy = useAuthStore((s) => s.busy);

  const settingsStore = useSettingsStore();

  const [stepIndex, setStepIndex] = useState(0);
  const [focusAreas, setFocusAreas] = useState<FocusArea[]>([]);
  const [routineTimes, setRoutineTimes] = useState<TimeOfDay[]>([]);
  const [habitGoal, setHabitGoal] = useState(3);
  const [wellness, setWellness] = useState<WellnessPriority[]>([]);
  const [enabledModules, setEnabledModules] = useState<AppModule[]>(
    ALL_MODULES.filter((m) => m.defaultOn).map((m) => m.id),
  );

  const step = STEPS[stepIndex]!;
  const isLast = stepIndex === STEPS.length - 1;
  const progress = (stepIndex + 1) / STEPS.length;

  function toggle<T>(list: T[], value: T, setter: (v: T[]) => void) {
    setter(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  }

  const canAdvance = useMemo(() => {
    switch (step.id) {
      case 'focus':
        return focusAreas.length > 0;
      case 'times':
        return routineTimes.length > 0;
      case 'wellness':
        return wellness.length > 0;
      default:
        return true;
    }
  }, [step.id, focusAreas, routineTimes, wellness]);

  async function next() {
    if (!isLast) {
      haptic.light();
      setStepIndex((i) => i + 1);
      return;
    }
    settingsStore.set({ enabledModules });
    await completeOnboarding({
      focusAreas,
      preferredRoutineTimes: routineTimes,
      habitGoal,
      wellnessPriorities: wellness,
    });
  }

  function back() {
    if (stepIndex === 0) return;
    haptic.light();
    setStepIndex((i) => i - 1);
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      <View style={styles.topBar}>
        {stepIndex > 0 ? (
          <IconButton icon="chevron-back" onPress={back} accessibilityLabel="Go back" />
        ) : (
          <View style={styles.iconSpacer} />
        )}
        <View style={styles.progressWrap}>
          <ProgressBar progress={progress} />
        </View>
        <Text variant="caption" color="textMuted">
          {stepIndex + 1}/{STEPS.length}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text variant="caption" color="accentDeep" style={styles.kicker}>
          {profile?.displayName ? `Hi ${profile.displayName.split(' ')[0]} ·` : ''} Let's set the
          tone
        </Text>
        <Text variant="title" style={styles.title}>
          {step.title}
        </Text>
        <Text variant="body" color="textSecondary" style={styles.subtitle}>
          {step.subtitle}
        </Text>

        <View style={styles.options}>
          {step.id === 'focus' &&
            FOCUS_AREAS.map((o) => (
              <SelectableCard
                key={o.id}
                title={o.label}
                description={o.description}
                icon={o.icon as keyof typeof Ionicons.glyphMap}
                selected={focusAreas.includes(o.id)}
                onPress={() => toggle(focusAreas, o.id, setFocusAreas)}
              />
            ))}

          {step.id === 'times' &&
            ROUTINE_TIMES.map((o) => (
              <SelectableCard
                key={o.id}
                title={o.label}
                description={o.range}
                icon={o.icon as keyof typeof Ionicons.glyphMap}
                selected={routineTimes.includes(o.id)}
                onPress={() => toggle(routineTimes, o.id, setRoutineTimes)}
              />
            ))}

          {step.id === 'habits' && <HabitGoalStepper value={habitGoal} onChange={setHabitGoal} />}

          {step.id === 'wellness' &&
            WELLNESS_PRIORITIES.map((o) => (
              <SelectableCard
                key={o.id}
                title={o.label}
                description={o.description}
                icon={o.icon as keyof typeof Ionicons.glyphMap}
                selected={wellness.includes(o.id)}
                onPress={() => toggle(wellness, o.id, setWellness)}
              />
            ))}

          {step.id === 'modules' &&
            ALL_MODULES.map((mod) => (
              <SelectableCard
                key={mod.id}
                title={mod.label}
                icon={mod.icon as keyof typeof Ionicons.glyphMap}
                selected={enabledModules.includes(mod.id)}
                onPress={() => toggle(enabledModules, mod.id, setEnabledModules)}
              />
            ))}
        </View>
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: theme.colors.border }]}>
        <Button
          label={isLast ? 'Begin' : 'Continue'}
          onPress={next}
          loading={busy}
          disabled={!canAdvance}
        />
      </View>
    </SafeAreaView>
  );
}

function HabitGoalStepper({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.stepper,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
      ]}
    >
      <IconButton
        icon="remove"
        tone="soft"
        onPress={() => onChange(Math.max(1, value - 1))}
        accessibilityLabel="One fewer habit a day"
      />
      <View style={styles.stepperValue}>
        <Text variant="display">{value}</Text>
        <Text variant="caption" color="textMuted">
          habit{value === 1 ? '' : 's'} a day
        </Text>
      </View>
      <IconButton
        icon="add"
        tone="soft"
        onPress={() => onChange(Math.min(12, value + 1))}
        accessibilityLabel="One more habit a day"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  iconSpacer: { width: 40, height: 40 },
  progressWrap: { flex: 1 },
  content: { paddingHorizontal: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing['4xl'] },
  kicker: { marginBottom: spacing.sm, fontWeight: '600' },
  title: { marginBottom: spacing.sm },
  subtitle: { marginBottom: spacing['3xl'], maxWidth: 340 },
  options: { gap: spacing['sm+'] },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing['3xl'],
    paddingVertical: spacing['3xl'],
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stepperValue: { alignItems: 'center', gap: spacing['2xs'] },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
