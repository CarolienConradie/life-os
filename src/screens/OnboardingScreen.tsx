import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { ProgressBar } from '@/components/ProgressBar';
import { SelectableCard } from '@/components/SelectableCard';
import { Text } from '@/components/Text';
import { FOCUS_AREAS, WELLNESS_PRIORITIES } from '@/constants/options';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useAuthStore } from '@/store/authStore';
import { ALL_MODULES, type AppModule, useSettingsStore } from '@/store/settingsStore';
import type { FocusArea, WellnessPriority } from '@/types';
import { haptic } from '@/utils/haptics';

type StepId = 'focus' | 'wellness' | 'modules';

const STEPS: { id: StepId; title: string; subtitle: string }[] = [
  {
    id: 'focus',
    title: 'What do you want\nto focus on?',
    subtitle: 'Pick as many as you like. They show on your profile.',
  },
  {
    id: 'wellness',
    title: 'What do you want\nto keep an eye on?',
    subtitle: 'Pick as many as you like. They show on your profile.',
  },
  {
    id: 'modules',
    title: 'What would you\nlike to use?',
    subtitle: 'Turn on what you need. You can change this in Settings.',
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
      case 'wellness':
        return wellness.length > 0;
      default:
        return true;
    }
  }, [step.id, focusAreas, wellness]);

  async function next() {
    if (!isLast) {
      haptic.light();
      setStepIndex((i) => i + 1);
      return;
    }
    settingsStore.set({ enabledModules });
    await completeOnboarding({
      focusAreas,
      wellnessPriorities: wellness,
    });
  }

  function back() {
    if (stepIndex === 0) return;
    haptic.light();
    setStepIndex((i) => i - 1);
  }

  return (
    <SafeAreaView role="main" style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      <View style={[styles.topBar, styles.column]}>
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

      <ScrollView
        contentContainerStyle={[styles.content, styles.column]}
        showsVerticalScrollIndicator={false}
      >
        <Text variant="caption" color="accentDeep" style={styles.kicker}>
          {profile?.displayName
            ? `Hi ${profile.displayName.split(' ')[0]}. A few questions first`
            : 'A few questions first'}
        </Text>
        <Text variant="title" heading={1} style={styles.title}>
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
        <View style={[styles.column, styles.footerInner]}>
          <Button
            label={isLast ? 'Open LifeOS' : 'Next question'}
            onPress={next}
            loading={busy}
            disabled={!canAdvance}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  // One readable column on a desktop, the full width of a phone.
  column: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  iconSpacer: { width: 44, height: 44 },
  progressWrap: { flex: 1 },
  content: { paddingHorizontal: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing['4xl'] },
  kicker: { marginBottom: spacing.sm, fontWeight: '600' },
  title: { marginBottom: spacing.sm },
  subtitle: { marginBottom: spacing['3xl'], maxWidth: 340 },
  options: { gap: spacing['sm+'] },
  footerInner: { paddingHorizontal: spacing.xl },
  footer: {
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
