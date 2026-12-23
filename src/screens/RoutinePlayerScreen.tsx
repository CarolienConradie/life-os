import Ionicons from '@expo/vector-icons/Ionicons';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Checkbox } from '@/components/Checkbox';
import { HabitIcon } from '@/components/HabitIcon';
import { IconButton } from '@/components/IconButton';
import { Pressable } from '@/components/Pressable';
import { ProgressRing } from '@/components/ProgressRing';
import { Screen } from '@/components/Screen';
import { SkipButton } from '@/components/SkipButton';
import { Text } from '@/components/Text';
import { TimePicker } from '@/components/TimePicker';
import { radius, spacing } from '@/constants/theme';
import { RoughDayOfferCard } from '@/features/routines/RoughDayOfferCard';
import { RoutineFocus } from '@/features/routines/RoutineFocus';
import { RoutineSkipWhy } from '@/features/routines/RoutineSkipWhy';
import { StepClock } from '@/features/routines/StepClock';
import { StepExtras } from '@/features/routines/StepExtras';
import { speechAvailable } from '@/features/routines/stepSpeech';
import { useNow } from '@/hooks/useNow';
import { useRoutineTypeMeta } from '@/hooks/useRoutineTypeMeta';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { useHabitsStore } from '@/store/habitsStore';
import {
  daySnapshot,
  hasEssentialSubset,
  isEssentialsOnly,
  nextStep,
  routineTotalMinutes,
  selectActiveRoutines,
  selectRoutineById,
  startedTimeToday,
  useRoutinesStore,
} from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useToday } from '@/store/todayStore';
import { DAY_UNDO_ICON, useUndoStore } from '@/store/undoStore';
import { logTap } from '@/store/usageLog';
import type { Routine } from '@/types';
import {
  animateLayout,
  formatClock,
  haptic,
  isRunPaused,
  planLine,
  routineDayState,
  startOn,
  stepLabel,
  stepsFor,
} from '@/utils';
import { roughDayOffer } from '@/utils/roughDayOffer';
import { finishLine, runFinish } from '@/utils/routineFinish';

type PlayerRoute = RouteProp<AppStackParamList, 'RoutinePlayer'>;
type Nav = NativeStackNavigationProp<AppStackParamList>;

export function RoutinePlayerScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const route = useRoute<PlayerRoute>();
  // The day, so the player redraws at midnight with the daily reset applied.
  const today = useToday();
  const routine = useRoutinesStore(selectRoutineById(route.params.routineId));
  const routines = useRoutinesStore(selectActiveRoutines);
  const toggleStep = useRoutinesStore((s) => s.toggleStep);
  const skipStep = useRoutinesStore((s) => s.skipStep);
  const setStartTime = useRoutinesStore((s) => s.setStartTime);
  const toggleEssentialsOnly = useRoutinesStore((s) => s.toggleEssentialsOnly);
  const resetCompletion = useRoutinesStore((s) => s.resetCompletion);
  const restoreDay = useRoutinesStore((s) => s.restoreDay);
  const skipToday = useRoutinesStore((s) => s.skipToday);
  const unskipToday = useRoutinesStore((s) => s.unskipToday);
  const swapToday = useRoutinesStore((s) => s.swapToday);
  const unswapToday = useRoutinesStore((s) => s.unswapToday);
  const stopToday = useRoutinesStore((s) => s.stopToday);
  const unstopToday = useRoutinesStore((s) => s.unstopToday);
  const pauseRun = useRoutinesStore((s) => s.pauseRun);
  const resumeRun = useRoutinesStore((s) => s.resumeRun);
  const extendStep = useRoutinesStore((s) => s.extendStep);
  const autoAdvance = useSettingsStore((s) => s.routineAutoAdvance);
  const setAutoAdvance = useSettingsStore((s) => s.setRoutineAutoAdvance);
  const speech = useSettingsStore((s) => s.routineSpeech);
  const setSpeech = useSettingsStore((s) => s.setRoutineSpeech);
  const canSpeak = speechAvailable();
  const offerAnswered = useSettingsStore(
    (s) => !!routine && s.routineOfferAnsweredOn[routine.id] === today,
  );
  const answerRoutineOffer = useSettingsStore((s) => s.answerRoutineOffer);
  // Redrawn each half minute, so the rough-day offer turns up on its own when
  // the clock passes the plan.
  const now = useNow(30_000);
  const pushUndo = useUndoStore((s) => s.push);
  // Focus mode: the player full screen, screen kept on, big controls.
  const focus = !!route.params.focus;
  const setFocus = useCallback(
    (on: boolean) => navigation.setParams({ focus: on || undefined }),
    [navigation],
  );
  const meta = useRoutineTypeMeta(routine?.type);
  // A step's time is up while the player is on screen: with auto-advance on,
  // tick it, read fresh from the store, so a step ticked by hand a moment
  // earlier is never un-ticked by the timer.
  const autoAdvanceStep = useCallback(
    (stepId: string) => {
      if (!autoAdvance) return;
      const fresh = selectRoutineById(route.params.routineId)(useRoutinesStore.getState());
      if (!fresh || fresh.completedStepIds.includes(stepId)) return;
      if ((fresh.skippedStepIds ?? []).includes(stepId)) return;
      void toggleStep(fresh.id, stepId);
    },
    [autoAdvance, route.params.routineId, toggleStep],
  );
  const habits = useHabitsStore((s) => s.habits);
  const habitsById = useMemo(() => new Map(habits.map((h) => [h.id, h])), [habits]);

  if (!routine) {
    return (
      <Screen>
        <View style={styles.header}>
          <IconButton
            icon="chevron-back"
            onPress={() => navigation.goBack()}
            accessibilityLabel="Go back"
          />
        </View>
        <Text variant="body" color="textMuted" center style={{ marginTop: spacing['5xl'] }}>
          This routine is no longer available.
        </Text>
      </Screen>
    );
  }

  const accent = meta.color;
  // One reading of the day, shared with every other surface. Replaced and
  // skipped are decisions about the whole routine and are read before its
  // steps: a swap is not a finish, whatever its steps say.
  const day = routineDayState(routine, routines, today);
  const { status, replacedBy, standingInFor } = day;
  const standsDown = status === 'skipped' || status === 'replaced';
  const open = status === 'notStarted' || status === 'inProgress';
  const current = open ? nextStep(routine) : null;
  const running = { paused: isRunPaused(startOn(routine.startLog, today)) };
  const totalMinutes = routineTotalMinutes(routine);
  const startedTime = startedTimeToday(routine);
  const backup = routine.backupRoutineId
    ? (routines.find((r) => r.id === routine.backupRoutineId) ?? null)
    : null;
  const inLite = isEssentialsOnly(routine);
  // How the run went, once it is done: nothing when there is no honest length.
  const finish = status === 'done' ? runFinish(routine, today) : null;
  // The way through on a rough day, offered once a run. Not for a routine
  // standing in for another: that is already the way through.
  const offer =
    open && day.due && !standingInFor && !offerAnswered
      ? roughDayOffer(routine, { now, date: today, planB: !!backup })
      : null;

  /** Carrying on past the offer answers it, the same as Keep going: it was
   *  there, and the run went on. */
  function settleOffer() {
    if (offer) answerRoutineOffer(routine!.id, today);
  }

  function essentialsFromOffer() {
    const id = routine!.id;
    haptic.light();
    animateLayout();
    settleOffer();
    void toggleEssentialsOnly(id);
    pushUndo(
      `Essentials only for ${routine!.name}`,
      () => void toggleEssentialsOnly(id),
      undefined,
      DAY_UNDO_ICON,
    );
  }

  // Plan B is a substitution like any other: the routine you walked away from
  // stands down as replaced and Plan B takes over its slot. Navigating alone
  // left the day's plan claiming this one was still waiting while you ran
  // something else.
  function switchToPlanB() {
    if (!backup) return;
    const id = routine!.id;
    const name = routine!.name;
    settleOffer();
    void swapToday(id, backup.id).then(() => {
      navigation.replace('RoutinePlayer', { routineId: backup.id });
      pushUndo(
        `Running ${backup.name} instead of ${name}`,
        () => void unswapToday(id),
        undefined,
        DAY_UNDO_ICON,
      );
    });
  }

  function onSetStart(hhmm: string | undefined) {
    if (!hhmm) return void setStartTime(routine!.id, undefined);
    const [h, m] = hhmm.split(':');
    const d = new Date();
    d.setHours(Number(h), Number(m), 0, 0);
    void setStartTime(routine!.id, d.toISOString());
  }

  // The store sends the haptic and sound for a step; firing one here as well
  // buzzed twice for every tap.
  function markCurrent() {
    if (!current) return;
    logTap('routine.step.done');
    settleOffer();
    animateLayout();
    toggleStep(routine!.id, current.id);
  }

  function toggle(stepId: string) {
    if (!routine!.completedStepIds.includes(stepId)) logTap('routine.step.done');
    settleOffer();
    animateLayout();
    toggleStep(routine!.id, stepId);
  }

  function skipCurrent() {
    if (!current) return;
    logTap('routine.step.skip');
    settleOffer();
    animateLayout();
    skipStep(routine!.id, current.id);
  }

  function skip(stepId: string) {
    if (!routine!.skippedStepIds?.includes(stepId)) logTap('routine.step.skip');
    settleOffer();
    animateLayout();
    skipStep(routine!.id, stepId);
  }

  /** Start over wipes the day, so it can be taken back: a stray tap on this at
   *  6am used to cost the whole morning's record. */
  function startOver() {
    const before = daySnapshot(routine!);
    haptic.light();
    animateLayout();
    void resetCompletion(routine!.id);
    pushUndo(
      `Started ${routine!.name} over`,
      () => void restoreDay(routine!.id, before),
      undefined,
      DAY_UNDO_ICON,
    );
  }

  /** "That's all of it today": the steps left stay undecided, and the routine
   *  stops asking. Recorded as a run that began, not as a skip. */
  function stopHere() {
    const { handled, total } = day;
    haptic.light();
    void stopToday(routine!.id);
    pushUndo(
      `Stopped ${routine!.name} at ${handled} of ${total}`,
      () => void unstopToday(routine!.id),
      undefined,
      DAY_UNDO_ICON,
    );
    navigation.goBack();
  }

  function undoDay() {
    haptic.light();
    animateLayout();
    if (status === 'skipped') void unskipToday(routine!.id);
    else if (status === 'replaced') void unswapToday(routine!.id);
    else if (status === 'stopped') void unstopToday(routine!.id);
  }

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton icon="close" onPress={() => navigation.goBack()} accessibilityLabel="Close" />
        <View style={styles.headerActions}>
          {/* Editing from inside the player, rather than only from the list.
              A step you want to change is a step you are standing on: closing
              the routine, finding it again and opening the builder is three
              moves for a one-word edit. */}
          <IconButton
            icon="stats-chart-outline"
            tone="surface"
            size={18}
            accessibilityLabel={`${routine.name}: plan and last runs`}
            onPress={() => navigation.navigate('RoutineDetail', { routineId: routine.id })}
          />
          <IconButton
            icon="create-outline"
            tone="surface"
            size={18}
            accessibilityLabel={`Edit ${routine.name}`}
            onPress={() => navigation.navigate('RoutineBuilder', { routineId: routine.id })}
          />
          <IconButton
            icon="refresh-outline"
            tone="surface"
            size={18}
            accessibilityLabel="Start over"
            onPress={startOver}
          />
          {status === 'inProgress' && (
            <IconButton
              icon="expand-outline"
              tone="surface"
              size={18}
              accessibilityLabel="Focus: full screen, screen kept on"
              onPress={() => setFocus(true)}
            />
          )}
        </View>
      </View>

      {/* Identity + progress */}
      <View style={styles.identity}>
        <View style={[styles.icon, { backgroundColor: accent + '22' }]}>
          <Ionicons name={meta.icon as keyof typeof Ionicons.glyphMap} size={24} color={accent} />
        </View>
        <Text variant="title" heading={1}>
          {routine.name}
        </Text>
        <Text variant="caption" color="textMuted">
          {meta.label}
          {totalMinutes > 0 ? ` · ~${totalMinutes} min` : ` · ${meta.window}`}
        </Text>
        {standingInFor && (
          // Why this routine is on today's plan at all when its own schedule
          // does not call for it.
          <Text variant="caption" color="textMuted">
            Running instead of {standingInFor.name}
          </Text>
        )}
        {status === 'notStarted' && day.due && <PlanLine routine={routine} />}
      </View>

      {/* Start time + rough-day actions */}
      <View style={styles.controlRow}>
        {!standsDown && (
          <TimePicker
            value={startedTime}
            onChange={onSetStart}
            label={startedTime ? undefined : 'Log start time'}
          />
        )}
        {open && hasEssentialSubset(routine) && (
          <Pressable
            onPress={() => {
              haptic.light();
              animateLayout();
              settleOffer();
              toggleEssentialsOnly(routine.id);
            }}
            accessibilityRole="button"
            accessibilityLabel={inLite ? 'Show all steps' : 'Essentials only'}
            style={[
              styles.pill,
              {
                borderColor: inLite ? accent : theme.colors.border,
                backgroundColor: inLite ? accent + '18' : theme.colors.surface,
              },
            ]}
          >
            <Ionicons name="star" size={13} color={inLite ? accent : theme.colors.textMuted} />
            <Text variant="caption" color={inLite ? 'accentDeep' : 'textSecondary'}>
              {inLite ? 'Show all' : 'Essentials'}
            </Text>
          </Pressable>
        )}
        {backup && open && (
          <Pressable
            onPress={switchToPlanB}
            accessibilityRole="button"
            accessibilityLabel={`Switch to ${backup.name}`}
            style={[styles.pill, { borderColor: theme.colors.border }]}
          >
            <Ionicons name="swap-horizontal" size={13} color={theme.colors.textMuted} />
            <Text variant="caption" color="textSecondary" numberOfLines={1}>
              Plan B
            </Text>
          </Pressable>
        )}
        {status === 'notStarted' && (
          <Pressable
            onPress={() => {
              animateLayout();
              void skipToday(routine.id);
            }}
            accessibilityRole="button"
            accessibilityLabel="Skip this routine for today"
            style={[styles.pill, { borderColor: theme.colors.danger + '55' }]}
          >
            <Ionicons name="play-skip-forward-outline" size={13} color={theme.colors.textMuted} />
            <Text variant="caption" color="textSecondary">
              Skip today
            </Text>
          </Pressable>
        )}
        {status === 'inProgress' && (
          // Once begun, the way out is to stop, not to skip: skipping filed a
          // morning that happened as one that didn't.
          <Pressable
            onPress={stopHere}
            accessibilityRole="button"
            accessibilityLabel="Stop here, and set the rest aside for today"
            style={[styles.pill, { borderColor: theme.colors.border }]}
          >
            <Ionicons name="stop-circle-outline" size={13} color={theme.colors.textMuted} />
            <Text variant="caption" color="textSecondary">
              Stop here
            </Text>
          </Pressable>
        )}
      </View>

      {offer && (
        <RoughDayOfferCard
          offer={offer}
          planB={backup}
          accent={accent}
          onEssentials={essentialsFromOffer}
          onPlanB={switchToPlanB}
          onKeepGoing={() => {
            haptic.light();
            animateLayout();
            settleOffer();
          }}
        />
      )}

      <Card padding={20} style={styles.progressCard}>
        <ProgressRing
          progress={standsDown || day.total === 0 ? 0 : day.handled / day.total}
          size={96}
          strokeWidth={9}
          color={
            standsDown || status === 'stopped'
              ? theme.colors.textFaint
              : status === 'done'
                ? theme.colors.success
                : accent
          }
          label={standsDown ? '–' : `${day.handled}/${day.total}`}
          caption={
            status === 'replaced'
              ? 'replaced'
              : status === 'skipped'
                ? 'skipped'
                : status === 'stopped'
                  ? 'stopped'
                  : 'steps'
          }
        />
        <View style={styles.progressText}>
          {status === 'replaced' ? (
            <>
              <Text variant="heading">{replacedBy?.name ?? 'Another routine'} instead</Text>
              <Text variant="body" color="textMuted">
                It took this slot today. Undo to pick this one back up.
              </Text>
            </>
          ) : status === 'skipped' ? (
            <>
              <Text variant="heading">Skipped for today</Text>
              <Text variant="body" color="textMuted">
                Undo to pick it back up later.
              </Text>
            </>
          ) : status === 'stopped' ? (
            <>
              <Text variant="heading">
                Stopped at {day.handled} of {day.total}
              </Text>
              <Text variant="body" color="textMuted">
                The rest is set aside for today. Pick it back up to carry on.
              </Text>
            </>
          ) : status === 'done' ? (
            <>
              <Text variant="heading">Routine complete</Text>
              <Text variant="body" color="textMuted">
                {finish
                  ? finishLine(finish)
                  : day.skipped > 0
                    ? `Done. ${day.completed} ${day.completed === 1 ? 'step' : 'steps'}, ${day.skipped} set aside.`
                    : 'Every step done.'}
              </Text>
            </>
          ) : current ? (
            <>
              <Text variant="label" color="textMuted">
                Now
              </Text>
              <Text variant="heading" numberOfLines={2}>
                {stepLabel(current)}
              </Text>
              <StepExtras step={current} />
              {/* The habit this step counts toward: ticking it logs that too. */}
              {current.habit && habitsById.get(current.habit.id) && (
                <View style={styles.metaItem}>
                  <HabitIcon
                    icon={habitsById.get(current.habit.id)!.icon}
                    size={13}
                    color={theme.colors.textMuted}
                  />
                  <Text variant="caption" color="textMuted" numberOfLines={1}>
                    Counts toward {habitsById.get(current.habit.id)!.name}
                  </Text>
                </View>
              )}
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
              {status === 'inProgress' && (
                <StepClock routine={routine} accent={accent} onTimeUp={autoAdvanceStep} />
              )}
            </>
          ) : null}
        </View>
      </Card>

      {/* Why it was let go, asked after the skip so skipping stays one tap. */}
      {status === 'skipped' && <RoutineSkipWhy routine={routine} date={today} />}

      {status === 'skipped' || status === 'replaced' || status === 'stopped' ? (
        <Button
          label={
            status === 'skipped'
              ? 'Undo skip'
              : status === 'replaced'
                ? 'Undo swap'
                : 'Pick it back up'
          }
          icon="arrow-undo-outline"
          onPress={undoDay}
          style={styles.cta}
        />
      ) : status === 'done' ? (
        <Button
          label="Done"
          icon="checkmark"
          onPress={() => navigation.goBack()}
          style={styles.cta}
        />
      ) : status === 'notStarted' ? (
        <>
          {/* Start starts the clock. Ticking the first step without it still
              works, but the run then begins at the end of step 1. */}
          <Button
            label="Start"
            icon="play"
            onPress={() => {
              haptic.light();
              settleOffer();
              void setStartTime(routine.id, new Date().toISOString());
              setFocus(true);
            }}
            style={styles.cta}
          />
          <Button
            label="Mark done & continue"
            icon="checkmark"
            variant="ghost"
            onPress={markCurrent}
            style={styles.skipCta}
          />
        </>
      ) : (
        <>
          <Button
            label="Mark done & continue"
            icon="checkmark"
            onPress={markCurrent}
            style={styles.cta}
          />
          <View style={styles.clockControls}>
            <ControlPill
              icon={running.paused ? 'play' : 'pause'}
              label={running.paused ? 'Resume' : 'Pause'}
              onPress={() => void (running.paused ? resumeRun(routine.id) : pauseRun(routine.id))}
            />
            {current?.durationMinutes ? (
              <>
                <ControlPill
                  icon="add"
                  label="1 min"
                  accessibilityLabel="One more minute"
                  onPress={() => void extendStep(routine.id, current.id, 1)}
                />
                <ControlPill
                  icon="add"
                  label="5 min"
                  accessibilityLabel="Five more minutes"
                  onPress={() => void extendStep(routine.id, current.id, 5)}
                />
              </>
            ) : null}
            <ControlPill icon="play-skip-forward-outline" label="Skip step" onPress={skipCurrent} />
            <ControlPill
              icon={autoAdvance ? 'checkbox' : 'square-outline'}
              label="Auto-advance"
              accessibilityLabel="Move on when a step's time is up"
              selected={autoAdvance}
              onPress={() => setAutoAdvance(!autoAdvance)}
            />
            {/* Spoken step names in focus mode: offered only where this
                device can speak. */}
            {canSpeak && (
              <ControlPill
                icon={speech.steps ? 'checkbox' : 'square-outline'}
                label="Speak steps"
                accessibilityLabel="Say each step's name aloud in focus mode"
                selected={speech.steps}
                onPress={() => setSpeech({ steps: !speech.steps })}
              />
            )}
            {canSpeak && speech.steps && (
              <ControlPill
                icon={speech.fiveMinutes ? 'checkbox' : 'square-outline'}
                label="Say “5 min left”"
                accessibilityLabel="Say when five minutes are left of a step"
                selected={speech.fiveMinutes}
                onPress={() => setSpeech({ fiveMinutes: !speech.fiveMinutes })}
              />
            )}
          </View>
        </>
      )}

      {/* All steps */}
      <Text variant="label" color="textMuted" style={styles.listLabel}>
        All steps
      </Text>
      <Card padding={8}>
        {/* Today's steps: one with days of its own isn't here on the others. */}
        {stepsFor(routine, today).map((step, i) => {
          const done = routine.completedStepIds.includes(step.id);
          const stepSkipped = (routine.skippedStepIds ?? []).includes(step.id);
          const isCurrent = current?.id === step.id;
          // A skipped or replaced routine's steps wait on that decision: shown,
          // so the routine is still recognisable, but not offered.
          if (standsDown) {
            return (
              <View key={step.id} style={styles.stepRow}>
                <View style={[styles.restingDot, { borderColor: theme.colors.border }]} />
                <View style={styles.stepBody}>
                  <Text variant="body" color="textMuted" numberOfLines={2}>
                    {stepLabel(step)}
                  </Text>
                </View>
                <Text variant="caption" color="textMuted" style={styles.stepIndex}>
                  {i + 1}
                </Text>
              </View>
            );
          }
          return (
            <Pressable
              holdsControls
              accessibilityRole="button"
              accessibilityLabel={done ? `Untick ${step.title}` : `Tick ${step.title}`}
              key={step.id}
              onPress={() => toggle(step.id)}
              style={[
                styles.stepRow,
                isCurrent && { backgroundColor: accent + '12', borderRadius: radius.md },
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
                <Checkbox
                  checked={done}
                  onToggle={() => toggle(step.id)}
                  color={accent}
                  accessibilityLabel={step.title}
                />
              )}
              <View style={styles.stepBody}>
                <View style={styles.stepTitleRow}>
                  {step.essential && (
                    <Ionicons name="star" size={12} color={theme.colors.warning} />
                  )}
                  <Text
                    variant="body"
                    style={[
                      styles.stepTitleText,
                      (done || stepSkipped) && {
                        color: theme.colors.textMuted,
                        textDecorationLine: done ? 'line-through' : 'none',
                      },
                    ]}
                    numberOfLines={2}
                  >
                    {stepLabel(step)}
                  </Text>
                </View>
                {step.optional && !done && !stepSkipped && (
                  <Text variant="caption" color="textMuted">
                    Optional
                  </Text>
                )}
                {step.habit && habitsById.get(step.habit.id) && !stepSkipped && (
                  <Text variant="caption" color="textMuted" numberOfLines={1}>
                    {done ? 'Logged for' : 'Counts toward'} {habitsById.get(step.habit.id)!.name}
                  </Text>
                )}
                {stepSkipped && (
                  <Text variant="caption" color="textMuted">
                    Skipped
                  </Text>
                )}
              </View>
              {step.timeBlock && (
                <Text variant="caption" color={isCurrent ? 'accentDeep' : 'textMuted'}>
                  {formatClock(step.timeBlock)}
                </Text>
              )}
              {/* An optional step is never asked for, so there is nothing to
                  set aside: no Skip. */}
              {!done && !stepSkipped && open && !step.optional ? (
                <View style={styles.stepSkipBtn}>
                  <SkipButton onSkip={() => skip(step.id)} label={`Skip ${step.title}`} size={24} />
                </View>
              ) : (
                <Text variant="caption" color="textMuted" style={styles.stepIndex}>
                  {i + 1}
                </Text>
              )}
            </Pressable>
          );
        })}
      </Card>
      <RoutineFocus
        visible={focus && (status === 'inProgress' || status === 'done')}
        routine={routine}
        day={day}
        accent={accent}
        paused={running.paused}
        onDone={markCurrent}
        onSkip={skipCurrent}
        onTogglePause={() => void (running.paused ? resumeRun(routine.id) : pauseRun(routine.id))}
        onMore={() => {
          if (current?.durationMinutes) void extendStep(routine.id, current.id, 1);
        }}
        onClose={() => setFocus(false)}
        notice={
          offer && (
            <RoughDayOfferCard
              offer={offer}
              planB={backup}
              accent={accent}
              onEssentials={essentialsFromOffer}
              onPlanB={switchToPlanB}
              onKeepGoing={() => {
                haptic.light();
                settleOffer();
              }}
            />
          )
        }
      />
    </Screen>
  );
}

/** When to start, or how starting now lands against the routine's time:
 *  redrawn each minute, so "Start by 7:27" turns into "Starting now finishes
 *  8:06, 6 min past 8:00" on its own. */
function PlanLine({ routine }: { routine: Routine }) {
  const now = useNow(30_000);
  const line = planLine(routine, now);
  if (!line) return null;
  return (
    <Text variant="caption" color="textMuted" center>
      {line}
    </Text>
  );
}

/** A small control under the main button: pause, more time, skip, auto. */
function ControlPill({
  icon,
  label,
  onPress,
  accessibilityLabel,
  selected,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
  selected?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      style={({ pressed }) => [
        styles.pill,
        {
          borderColor: selected ? theme.colors.accent : theme.colors.border,
          backgroundColor: theme.colors.surface,
        },
        pressed && { opacity: theme.interaction.pressedOpacity },
      ]}
    >
      <Ionicons name={icon} size={14} color={theme.colors.textMuted} />
      <Text variant="caption" color="textSecondary">
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  clockControls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  identity: {
    alignItems: 'center',
    gap: spacing['xs+'],
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stepTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing['xs+'] },
  stepTitleText: { flexShrink: 1 },
  icon: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  progressCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl },
  progressText: { flex: 1, gap: spacing.xs },
  currentMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing['2xs'],
  },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  cta: { marginTop: spacing.lg },
  skipCta: { marginTop: spacing.sm },
  listLabel: { marginTop: spacing['3xl'], marginBottom: spacing['sm+'], marginLeft: spacing.xs },
  skipDot: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  restingDot: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    borderWidth: 1.5,
  },
  stepSkipBtn: { padding: spacing.xs, width: 24, alignItems: 'center' },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  stepBody: { flex: 1 },
  stepIndex: { width: 18, textAlign: 'right' },
});
