import { Ionicons } from '@expo/vector-icons';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Checkbox } from '@/components/Checkbox';
import { IconButton } from '@/components/IconButton';
import { ProgressRing } from '@/components/ProgressRing';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { useRoutineTypeMeta } from '@/hooks/useRoutineTypeMeta';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import {
  nextStep,
  routineProgress,
  selectRoutineById,
  useRoutinesStore,
} from '@/store/routinesStore';
import { animateLayout, formatClock, haptic } from '@/utils';

type PlayerRoute = RouteProp<AppStackParamList, 'RoutinePlayer'>;

export function RoutinePlayerScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const route = useRoute<PlayerRoute>();
  const routine = useRoutinesStore(selectRoutineById(route.params.routineId));
  const toggleStep = useRoutinesStore((s) => s.toggleStep);
  const skipStep = useRoutinesStore((s) => s.skipStep);
  const resetCompletion = useRoutinesStore((s) => s.resetCompletion);
  const meta = useRoutineTypeMeta(routine?.type);

  if (!routine) {
    return (
      <Screen>
        <View style={styles.header}>
          <IconButton icon="chevron-back" onPress={() => navigation.goBack()} />
        </View>
        <Text variant="body" color="textMuted" center style={{ marginTop: 40 }}>
          This routine is no longer available.
        </Text>
      </Screen>
    );
  }

  const accent = meta.color;
  const progress = routineProgress(routine);
  const completedCount = routine.completedStepIds.length;
  const total = routine.steps.length;
  const current = nextStep(routine);
  const complete = !current;

  function markCurrent() {
    if (!current) return;
    haptic.success();
    animateLayout();
    toggleStep(routine!.id, current.id);
  }

  function toggle(stepId: string) {
    animateLayout();
    toggleStep(routine!.id, stepId);
  }

  function skipCurrent() {
    if (!current) return;
    haptic.light();
    animateLayout();
    skipStep(routine!.id, current.id);
  }

  function skip(stepId: string) {
    animateLayout();
    skipStep(routine!.id, stepId);
  }

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton icon="close" onPress={() => navigation.goBack()} />
        <IconButton
          icon="refresh-outline"
          tone="surface"
          size={18}
          accessibilityLabel="Start over"
          onPress={() => {
            haptic.light();
            animateLayout();
            resetCompletion(routine.id);
          }}
        />
      </View>

      {/* Identity + progress */}
      <View style={styles.identity}>
        <View style={[styles.icon, { backgroundColor: accent + '22' }]}>
          <Ionicons name={meta.icon as keyof typeof Ionicons.glyphMap} size={24} color={accent} />
        </View>
        <Text variant="title">{routine.name}</Text>
        <Text variant="caption" color="textMuted">
          {meta.label} · {meta.window}
        </Text>
      </View>

      <Card padding={20} style={styles.progressCard}>
        <ProgressRing
          progress={progress}
          size={96}
          strokeWidth={9}
          color={complete ? theme.colors.success : accent}
          label={`${completedCount}/${total}`}
          caption="steps"
        />
        <View style={styles.progressText}>
          {complete ? (
            <>
              <Text variant="heading">Routine complete</Text>
              <Text variant="body" color="textMuted">
                Beautifully done. Every step honoured.
              </Text>
            </>
          ) : (
            <>
              <Text variant="label" color="textMuted">
                Up next
              </Text>
              <Text variant="heading" numberOfLines={2}>
                {current.title}
              </Text>
              {(current.timeBlock || current.durationMinutes) && (
                <View style={styles.currentMeta}>
                  {current.timeBlock && (
                    <View style={styles.metaItem}>
                      <Ionicons name="time-outline" size={13} color={theme.colors.textMuted} />
                      <Text variant="caption" color="textMuted">
                        {formatClock(current.timeBlock)}
                      </Text>
                    </View>
                  )}
                  {current.durationMinutes ? (
                    <Text variant="caption" color="textMuted">
                      {current.durationMinutes} min
                    </Text>
                  ) : null}
                </View>
              )}
            </>
          )}
        </View>
      </Card>

      {complete ? (
        <Button
          label="Done"
          icon="checkmark"
          onPress={() => navigation.goBack()}
          style={styles.cta}
        />
      ) : (
        <>
          <Button
            label="Mark done & continue"
            icon="checkmark"
            onPress={markCurrent}
            style={styles.cta}
          />
          <Button
            label="Skip this step"
            icon="play-skip-forward-outline"
            variant="ghost"
            onPress={skipCurrent}
            style={styles.skipCta}
          />
        </>
      )}

      {/* All steps */}
      <Text variant="label" color="textMuted" style={styles.listLabel}>
        All steps
      </Text>
      <Card padding={8}>
        {routine.steps.map((step, i) => {
          const done = routine.completedStepIds.includes(step.id);
          const stepSkipped = (routine.skippedStepIds ?? []).includes(step.id);
          const isCurrent = current?.id === step.id;
          return (
            <Pressable
              key={step.id}
              onPress={() => toggle(step.id)}
              style={[
                styles.stepRow,
                isCurrent && { backgroundColor: accent + '12', borderRadius: 12 },
              ]}
            >
              {stepSkipped ? (
                <Pressable
                  onPress={() => skip(step.id)}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={`${step.title} skipped. Tap to undo.`}
                  style={[styles.skipDot, { borderColor: theme.colors.border }]}
                >
                  <Ionicons name="pause" size={13} color={theme.colors.textMuted} />
                </Pressable>
              ) : (
                <Checkbox checked={done} onToggle={() => toggle(step.id)} color={accent} />
              )}
              <View style={styles.stepBody}>
                <Text
                  variant="body"
                  style={[
                    (done || stepSkipped) && {
                      color: theme.colors.textFaint,
                      textDecorationLine: done ? 'line-through' : 'none',
                    },
                  ]}
                  numberOfLines={2}
                >
                  {step.title}
                </Text>
                {stepSkipped && (
                  <Text variant="caption" color="textFaint">
                    Skipped
                  </Text>
                )}
              </View>
              {step.timeBlock && (
                <Text variant="caption" color={isCurrent ? 'accentDeep' : 'textFaint'}>
                  {formatClock(step.timeBlock)}
                </Text>
              )}
              {!done && !stepSkipped ? (
                <Pressable
                  onPress={() => skip(step.id)}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={`Skip ${step.title}`}
                  style={styles.stepSkipBtn}
                >
                  <Ionicons
                    name="play-skip-forward-outline"
                    size={15}
                    color={theme.colors.textFaint}
                  />
                </Pressable>
              ) : (
                <Text variant="caption" color="textFaint" style={styles.stepIndex}>
                  {i + 1}
                </Text>
              )}
            </Pressable>
          );
        })}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
  },
  identity: { alignItems: 'center', gap: 6, marginTop: 8, marginBottom: 20 },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  progressCard: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  progressText: { flex: 1, gap: 4 },
  currentMeta: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 2 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cta: { marginTop: 16 },
  skipCta: { marginTop: 8 },
  listLabel: { marginTop: 28, marginBottom: 10, marginLeft: 4 },
  skipDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepSkipBtn: { padding: 4, width: 24, alignItems: 'center' },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  stepBody: { flex: 1 },
  stepIndex: { width: 18, textAlign: 'right' },
});
