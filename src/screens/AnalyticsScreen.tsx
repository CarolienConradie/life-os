import Ionicons from '@expo/vector-icons/Ionicons';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { IconButton } from '@/components/IconButton';
import { Pressable } from '@/components/Pressable';
import { Screen } from '@/components/Screen';
import { SegmentedControl } from '@/components/SegmentedControl';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import {
  BaselineDetail,
  DayShapeCard,
  FindingTile,
  ForestPlot,
  type ForestRow,
  HealthView,
  LoggingCalendarCard,
  MoodOverTimeCard,
  PlainLanguageCard,
  RecordHeader,
  RoutineRunCard,
  WritingThemesCard,
} from '@/features';
import { usePhrasedSummary } from '@/hooks/usePhrasedSummary';
import { useResearchDataset } from '@/hooks/useResearchDataset';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { useAppDayStore } from '@/store/appDayStore';
import { useDailyStateStore } from '@/store/dailyStateStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRitualSkipStore } from '@/store/ritualSkipStore';
import { selectActiveRoutines, useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';
import type { ISODateString, StateSlot } from '@/types';
import type { RoutineRun, WeekdayProfile, WindowComparison } from '@/utils';
import {
  addDays,
  awayDaysFinding,
  buildComparison,
  buildCoverage,
  buildDayShape,
  buildFindings,
  buildHabitTimeFindings,
  buildMoodSeries,
  buildRecordDays,
  buildRitualFindings,
  buildRoutineFindings,
  buildWeekdayProfile,
  buildWritingSummaries,
  type Finding,
  habitsWithoutWholeSpan,
  pooledChangeNote,
  rankedRuns,
  responsePaceFinding,
  sameAnswerFindings,
  skipReasonFinding,
  stepRates,
  stepTimes,
  straightLiningFinding,
  streakUnits,
  thinnestWeekdayLabel,
  todayISO,
  waitingLabel,
  weekdayOverlapNote,
  windowCaption,
  windowChangesNote,
} from '@/utils';

/**
 * Window lengths, in whole weeks.
 *
 * 30 and 90 days were the obvious choices and both are weekday-confounded: a
 * 30-day window holds four of some weekdays and five of others, so "this window
 * against the one before" compared two different mixes of weekend and weekday
 * and called the difference a change. Four, thirteen and two weeks each contain
 * every weekday the same number of times, which removes the confound rather
 * than adjusting for it.
 */
type WindowKey = '14' | '28' | '91';
const WINDOW_DAYS: Record<WindowKey, number> = { '14': 14, '28': 28, '91': 91 };

/** The measure every view is *about*. One choice, carried across the views, so
 *  the page has one subject at a time rather than one per card. */
type Measure = 'mood' | 'energy' | 'stress';

type ViewKey = 'findings' | 'patterns' | 'behaviour' | 'body' | 'words' | 'record';

/** The views that are *about* a measure. The rest, what you did, what you
 *  wrote, what was recorded: have no measure to be about. */
const MEASURE_VIEWS = new Set<ViewKey>(['findings', 'patterns']);

/**
 * Six questions, not eight.
 *
 * The day, the week and the trend were three separate tabs asking one question,
 * how does this measure move, sliced three ways, and splitting them put a
 * control between a reader and the next slice of the same thought. They are one
 * view with three sections now. Habits and routines were likewise two tabs for
 * one question: what did you actually do.
 *
 * Eight chips also did not fit: the strip scrolled, and "The record", the view
 * that says whether anything else on the page is readable: was the one off the
 * end of it.
 */
const VIEWS: { key: ViewKey; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'findings', label: 'What stands out', icon: 'search-outline' },
  // Second, so its chip is in view on a phone when Today opens it.
  { key: 'body', label: 'Your body', icon: 'heart-outline' },
  { key: 'patterns', label: 'Patterns', icon: 'pulse-outline' },
  { key: 'behaviour', label: 'What you did', icon: 'checkmark-circle-outline' },
  { key: 'words', label: 'In your words', icon: 'chatbubble-ellipses-outline' },
  { key: 'record', label: 'The record', icon: 'documents-outline' },
];

/**
 * Analytics: one question at a time.
 *
 * The first version of this screen put everything it could compute on one
 * page: an arc, eight finding cards, a weekday chart, a trend, a comparison, a
 * heatmap and the whole baseline audit, top to bottom. Every part of it was
 * true and the sum was unreadable: a wall you scroll past rather than a thing
 * you read. Volume is not depth.
 *
 * So the page asks you to *choose*, twice, and then says one thing:
 *
 *   1. **A view**: the day's shape, the week's shape, the trend, what you
 *      actually did, what you wrote, or the record behind all of it.
 *   2. **A measure**, on the three views that are about one: mood, energy or
 *      stress. It carries between them, so "how is my energy" stays the subject
 *      while you look at it three ways, and it is absent from the views that
 *      never read it rather than sitting there implying otherwise.
 *
 * Each view opens with **one sentence in plain language** and then the single
 * chart that sentence came from. The n, the gates and the caveats are still
 * there, underneath, in small type: a claim built on six observations must
 * still look thinner than one built on sixty. What changed is the order: the
 * finding first, its arithmetic second, rather than a stack of arithmetic you
 * are left to interpret.
 *
 * The rules from `docs/ANALYTICS-PLAN.md` are unchanged and non-negotiable: no
 * relationships between two variables at any sample size, no recommendations,
 * no targets, no score, and nothing stated below its evidence gate.
 */
export function AnalyticsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const theme = useTheme();

  const checkIns = useMoodCheckInStore((s) => s.checkIns);
  const stateEntries = useDailyStateStore((s) => s.entries);
  const habits = useHabitsStore((s) => s.habits);
  const tasks = useTasksStore((s) => s.tasks);
  const mornings = useMorningStore((s) => s.entries);
  const reflections = useReflectionStore((s) => s.reflections);
  const routines = useRoutinesStore(selectActiveRoutines);
  const ritualSkips = useRitualSkipStore((s) => s.skips);
  const appDays = useAppDayStore((s) => s.days);

  const [window, setWindow] = useState<WindowKey>('28');
  const [measure, setMeasure] = useState<Measure>('energy');
  // Findings lead. They are the answer to "what does all this add up to",
  // which is the question that opens the screen; the other views are how you
  // check one.
  // Today opens it on the body; everything else opens it on what stands out.
  const { params } = useRoute<RouteProp<AppStackParamList, 'Analytics'>>();
  const [view, setView] = useState<ViewKey>(params?.view ?? 'findings');

  const today = todayISO();
  const days = WINDOW_DAYS[window];
  const cutoff = addDays(today, -(days - 1));

  const { rows } = useResearchDataset(days);

  // What "4 weeks" actually holds: the dates, and a record that starts inside
  // the window. Said once here rather than in every finding.
  const caption = useMemo(
    () =>
      windowCaption(
        buildCoverage({ state: stateEntries, moods: checkIns, appDays }, days, today),
        days,
        today,
      ),
    [stateEntries, checkIns, appDays, days, today],
  );
  const questionsChanged = windowChangesNote(cutoff, today);
  // The comparison reads twice the window: this one and the one before it.
  const comparedFrom = addDays(cutoff, -days);

  const dayShape = useMemo(
    () => buildDayShape({ state: stateEntries, moods: checkIns }, measure, days, today),
    [stateEntries, checkIns, measure, days, today],
  );

  const weekday = useMemo(
    () => buildWeekdayProfile({ state: stateEntries, moods: checkIns }, measure, days, today),
    [stateEntries, checkIns, measure, days, today],
  );

  const comparison = useMemo(
    () => buildComparison({ state: stateEntries, moods: checkIns }, days, today),
    [stateEntries, checkIns, days, today],
  );

  const series = useMemo(
    () => buildMoodSeries({ checkIns, state: stateEntries }, { cutoff, today }),
    [checkIns, stateEntries, cutoff, today],
  );

  const findings = useMemo(
    () =>
      buildFindings(
        { state: stateEntries, moods: checkIns, habits, tasks, appDays },
        days,
        today,
        measure,
      ),
    [stateEntries, checkIns, habits, tasks, appDays, days, today, measure],
  );

  const writing = useMemo(
    () => buildWritingSummaries({ mornings, reflections }, days, today),
    [mornings, reflections, days, today],
  );

  // The missingness log, read back on the audit view where it belongs: these
  // are recorded decisions, not gaps, and they are the only thing that
  // distinguishes "not today" from "never opened the app".
  const habitTimes = useMemo(
    () => buildHabitTimeFindings(habits, days, today),
    [habits, days, today],
  );
  // Span habits with no whole span in the window: said under the plot, not
  // left off it in silence.
  const unplotted = useMemo(() => {
    const list = habitsWithoutWholeSpan(habits, days, today);
    if (list.length === 0) return null;
    const named = list.map((h) => `${h.name}, counted in whole ${streakUnits(h)}`).join('; ');
    return `Not on the plot yet: ${named}. This window holds none. A longer one will.`;
  }, [habits, days, today]);

  const ritualFindings = useMemo(
    () => buildRitualFindings(ritualSkips, days, today),
    [ritualSkips, days, today],
  );

  // How the answers were given, and why habits were set aside. Audit-side only:
  // shown where the check-in is answered, "you answered quickly" would change
  // how the next one is answered.
  const auditFindings = useMemo(
    () => [
      responsePaceFinding(stateEntries, days, today),
      straightLiningFinding(stateEntries, days, today),
      skipReasonFinding(habits, days, today),
    ],
    [stateEntries, habits, days, today],
  );
  const sameAnswer = useMemo(
    () => sameAnswerFindings(stateEntries, days, today),
    [stateEntries, days, today],
  );
  // Context for the coverage above it: a cluster of blank days is usually a
  // trip, and the timezone on each check-in already says where.
  const awayFinding = useMemo(
    () => awayDaysFinding(stateEntries, days, today),
    [stateEntries, days, today],
  );

  const findingById = (id: string) => findings.find((f) => f.id === id) ?? null;
  const habitFindings = findings.filter((f) => f.id.startsWith('habit-adherence-'));
  const statementFindings = findings.filter((f) => !f.id.startsWith('habit-adherence-'));
  // Scheduled habits the time plot has nothing to draw for, not done in the
  // window, or done only before tick times were kept. Named under the plot, so
  // a shorter list than the one above it is explained rather than a puzzle.
  const timed = new Set(habitTimes.map((f) => f.id.replace('habit-time-', '')));
  const untimedHabits = habitFindings
    .filter((f) => !timed.has(f.id.replace('habit-adherence-', '')))
    .map((f) => f.title);
  // Coverage leads the page as the record header; the rest are tiles.
  const coverage = findingById('coverage');
  const headlineFindings = statementFindings.filter((f) => f.id !== 'coverage');
  const windowLabel = `last ${days / 7} weeks`;
  const recordDays = useMemo(
    () => buildRecordDays({ state: stateEntries, moods: checkIns, appDays }, days, today),
    [stateEntries, checkIns, appDays, days, today],
  );

  // Routines are their own view rather than more cards in the findings list:
  // six routines × five findings is thirty statements, which is the wall this
  // screen was rebuilt to avoid. Grouped by routine, it reads as a page.
  const routineRuns = useMemo(() => rankedRuns(routines, days), [routines, days]);
  const routineFindings = useMemo(() => buildRoutineFindings(routines, days), [routines, days]);

  // The paragraph is written over whichever findings the current view is
  // *about*, not over everything the screen can compute. A summary of the whole
  // page would be the wall of undifferentiated claims this screen was rebuilt
  // to remove, restated in prose.
  const phraseable = useMemo(() => {
    if (view === 'behaviour') return [...habitFindings, ...routineFindings];
    if (view === 'findings') return statementFindings;
    return [];
  }, [view, routineFindings, habitFindings, statementFindings]);
  const { summary: phrased, loading: phrasing } = usePhrasedSummary(phraseable);

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          onPress={() => navigation.goBack()}
          accessibilityLabel="Go back"
        />
        <View style={{ flex: 1 }}>
          <Text variant="title" heading={1}>
            Analytics
          </Text>
          <Text variant="caption" color="textMuted">
            What the log adds up to
          </Text>
        </View>
      </View>

      {/* The view comes first: it is the question. The measure follows it, and
          only where it applies. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.viewRow}
      >
        {VIEWS.map((v) => {
          const active = v.key === view;
          return (
            <Pressable
              key={v.key}
              onPress={() => setView(v.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              aria-selected={active}
              accessibilityLabel={v.label}
              style={({ pressed }) => [
                styles.viewChip,
                {
                  backgroundColor: active ? theme.colors.accentSoft : theme.colors.surface,
                  borderColor: active ? theme.colors.accent : theme.colors.border,
                },
                pressed && { opacity: theme.interaction.pressedOpacity },
              ]}
            >
              <Ionicons
                name={v.icon}
                size={14}
                color={active ? theme.colors.accentDeep : theme.colors.textMuted}
              />
              <Text
                variant="caption"
                color={active ? 'accentDeep' : 'textMuted'}
                style={{ fontWeight: '600' }}
              >
                {v.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Mood, energy and stress are the subject of the day, week and trend
          views and of nothing else. It used to sit at the top of the page,
          above the view chips, which implied it governed all six, so "What you
          did" and "The record" appeared to be filtered by a measure they never
          read. A control that changes nothing is worse than a missing one:
          it teaches you the page is lying. */}
      {MEASURE_VIEWS.has(view) && (
        <View style={styles.measureRow}>
          <SegmentedControl<Measure>
            value={measure}
            onChange={setMeasure}
            segments={[
              { value: 'mood', label: 'Mood' },
              { value: 'energy', label: 'Energy' },
              { value: 'stress', label: 'Stress' },
            ]}
          />
        </View>
      )}

      <View style={styles.windowRow}>
        <SegmentedControl<WindowKey>
          value={window}
          onChange={setWindow}
          segments={[
            { value: '14', label: '2 weeks' },
            { value: '28', label: '4 weeks' },
            { value: '91', label: '13 weeks' },
          ]}
        />
        {/* Both lines are about the check-ins, which the body has no part in. */}
        {view !== 'body' && (
          <Text variant="caption" color="textMuted" style={styles.windowCaption}>
            {caption}
          </Text>
        )}
        {/* Louder than the caption: a window that joins two versions of a
            question changes how every figure built across the join reads. */}
        {view !== 'body' && questionsChanged && (
          <Text variant="caption" color="textMuted" style={styles.windowCaption}>
            {questionsChanged}
          </Text>
        )}
      </View>

      {view === 'findings' && (
        <View style={styles.stack}>
          {/* The record first: every number below stands on it. */}
          <RecordHeader coverage={coverage} days={recordDays} windowLabel={windowLabel} />

          <Section label="What stands out">
            <View style={styles.tiles}>
              {headlineFindings.map((f) => (
                <FindingTile
                  key={f.id}
                  finding={f}
                  reference={f.id === 'task-latency' ? 0 : undefined}
                />
              ))}
            </View>
          </Section>

          <PlainLanguageCard summary={phrased} loading={phrasing} />

          <Section
            label="Habits"
            note="Dot: the rate. Bar: the range the days support. Tap a habit for what it was built from."
          >
            <Card padding={spacing.lg}>
              <ForestPlot
                rows={findingRows(habitFindings)}
                {...RATE_AXIS}
                emptyLabel="No habits scheduled in this window."
              />
              {unplotted && (
                <Text variant="caption" color="textMuted" style={styles.unplotted}>
                  {unplotted}
                </Text>
              )}
            </Card>
          </Section>
        </View>
      )}

      {view === 'patterns' && (
        <View style={styles.stack}>
          {/* One question, how does this measure move, sliced three ways, in
              the order the slices get harder to see: the day you can feel, the
              week you might have noticed, the drift you cannot. */}
          <Section label="Through the day">
            <View style={styles.tiles}>
              {[findingById('low-point'), findingById('slot-drift')].map(
                (f) => f && <FindingTile key={f.id} finding={f} />,
              )}
            </View>
            <DayShapeCard
              shape={dayShape}
              measure={measure}
              onMeasureChange={setMeasure}
              showMeasureControl={false}
            />
          </Section>

          <Section label="Across the week">
            <Headline
              sentence={weekdayHeadline(weekday, measure)}
              fallback={`Your ${measure}, weekday by weekday.`}
              detail={
                weekday.nameable
                  ? (weekdayOverlapNote(weekday) ??
                    'A weekday is named only when its range stands clear of the next one.')
                  : `Needs six of every weekday before one can be named. Thinnest so far: ${thinnestWeekdayLabel(weekday)}.`
              }
            />
            <Card padding={spacing.lg}>
              <ForestPlot rows={weekdayRows(weekday)} {...SCORE_AXIS} />
            </Card>
          </Section>

          <Section label="Over time">
            <Headline
              sentence={comparisonSentence(comparison, measure, days)}
              fallback="Not enough of the window before this one to compare yet."
              detail={`Each row is the change against the ${days} days before, with its range. A range across the line at zero is a change the data cannot tell from noise.${
                pooledChangeNote(measure, comparedFrom, today)
                  ? ` The questions behind ${measure} changed inside these ${days * 2} days; its row says how.`
                  : ''
              }`}
            />
            <Card padding={spacing.lg}>
              <ForestPlot
                rows={compareRows(comparison, comparedFrom, today)}
                {...CHANGE_AXIS}
                reference={0}
              />
            </Card>
            <MoodOverTimeCard series={series} />
          </Section>
        </View>
      )}

      {view === 'behaviour' && (
        <View style={styles.stack}>
          <View style={styles.tiles}>
            {findingById('task-latency') && (
              <FindingTile finding={findingById('task-latency')!} reference={0} />
            )}
          </View>
          <PlainLanguageCard summary={phrased} loading={phrasing} />

          <Section
            label="Habits"
            note="Dot: the rate. Bar: the range the days support, longer when the logged days cluster. Tap a habit for its misses and its longest run."
          >
            <Card padding={spacing.lg}>
              <ForestPlot
                rows={findingRows(habitFindings)}
                {...RATE_AXIS}
                emptyLabel="No habits scheduled in this window."
              />
              {unplotted && (
                <Text variant="caption" color="textMuted" style={styles.unplotted}>
                  {unplotted}
                </Text>
              )}
            </Card>
          </Section>

          {habitTimes.length > 0 && (
            <Section
              label="When habits get done"
              note="Dot: the usual time of the first tick. Bar: where that usual time plausibly sits. A tick mark is the reminder. Ticks made on a later day carry no time and are left out."
            >
              <Card padding={spacing.lg}>
                <ForestPlot rows={timeRows(habitTimes)} {...CLOCK_AXIS} />
                {untimedHabits.length > 0 && (
                  <Text variant="caption" color="textMuted" style={styles.plotNote}>
                    Not drawn: {untimedHabits.join(', ')}. Nothing ticked for{' '}
                    {untimedHabits.length === 1 ? 'it' : 'them'} in this window carries a time.
                  </Text>
                )}
              </Card>
            </Section>
          )}

          <Section
            label="Routines"
            note="Starting and finishing are separate questions, and a replaced day is counted apart from a skipped one, since the slot was used by something else. Tap a row for how sure it is."
          >
            <Headline
              sentence={routineHeadline(routineRuns, routineFindings)}
              fallback="How your routines actually ran, and when they began."
            />
            {routineRuns.length === 0 ? (
              <Text variant="body" color="textMuted">
                No routines scheduled in this window.
              </Text>
            ) : (
              routineRuns.map((run) => (
                <RoutineRunCard
                  key={run.routine.id}
                  name={run.routine.name}
                  days={run.days}
                  findings={routineFindings.filter((f) => f.id.endsWith(run.routine.id))}
                  stepRates={stepRowsFor(run)}
                  steps={stepTimes(run).map((st) => ({
                    key: st.stepId,
                    label: st.title,
                    planned: st.planned,
                    usual: st.usual,
                  }))}
                />
              ))
            )}
          </Section>
        </View>
      )}

      {view === 'body' && (
        <HealthView windowDays={days} onSetUp={() => navigation.navigate('HealthSettings')} />
      )}

      {view === 'words' && (
        <View style={styles.stack}>
          <Headline
            sentence={writingHeadline(writing)}
            fallback="What you have written, counted but not interpreted."
            detail="Recurring words, counted in days rather than mentions: writing something three times in one entry is one day. Nothing here is read for meaning or turned into advice; a count cannot moralise, which is the point."
          />
          {writing.map((summary) => (
            <WritingThemesCard key={summary.source} summary={summary} />
          ))}
        </View>
      )}

      {view === 'record' && (
        <View style={styles.stack}>
          <RecordHeader coverage={coverage} days={recordDays} windowLabel={windowLabel} />
          {/* Follows the window control, in whole weeks. */}
          <LoggingCalendarCard state={stateEntries} moods={checkIns} weeks={Math.ceil(days / 7)} />
          {/* Context for the blanks (trips, stood-down rituals) then how the
              answers were given. No tile when there is nothing to say: the
              absence of a decision is not a finding. */}
          {(awayFinding || ritualFindings.length > 0) && (
            <Section label="Around the blanks">
              <View style={styles.tiles}>
                {awayFinding && <FindingTile finding={awayFinding} />}
                {ritualFindings.map((f) => (
                  <FindingTile key={f.id} finding={f} />
                ))}
              </View>
            </Section>
          )}
          <Section
            label="How the answers were given"
            note="Whether the record is answered or clicked through. Shown here and nowhere else, because a note about pace on the check-in itself would change the pace."
          >
            <View style={styles.tiles}>
              {auditFindings.map((f) => (
                <FindingTile key={f.id} finding={f} />
              ))}
            </View>
          </Section>
          {sameAnswer.length > 0 && (
            <Section
              label="The same answer, day after day"
              note="How often each question got its most common answer. A steady answer can be a steady truth, but a measure that barely moves cannot show a pattern through the day or the week, whatever the reason. Tap a row for how many answers it used."
            >
              <Card padding={spacing.lg}>
                {sameAnswer.map(({ slot, findings: slotFindings }, i) => (
                  <View key={slot} style={i > 0 && styles.plotGroup}>
                    <Text variant="caption" color="textMuted">
                      {SLOT_LABEL[slot]} check-in
                    </Text>
                    <ForestPlot rows={findingRows(slotFindings)} {...RATE_AXIS} />
                  </View>
                ))}
              </Card>
            </Section>
          )}
          <BaselineDetail rows={rows} />
        </View>
      )}

      <HowToRead />

      <Text variant="caption" color="textMuted" style={styles.footnote}>
        Every figure here describes what was recorded, and nothing more. Relationships between
        variables (whether one thing moves with another) are not shown at any sample size; they
        belong in the exported dataset, where the caveats can travel with the number.
      </Text>
    </Screen>
  );
}

/**
 * The week's headline, naming only the ends that are actually distinguishable.
 *
 * Four outcomes rather than two: both ends, one end, or neither. The old
 * sentence named both or stayed silent, which meant a clearly lowest Monday was
 * withheld because the other six days happened to be level.
 */
function weekdayHeadline(profile: WeekdayProfile, measure: Measure): string | null {
  const { highest, lowest } = profile;
  if (highest && lowest) {
    return `Your ${measure} is highest on ${highest.label}s and lowest on ${lowest.label}s.`;
  }
  if (lowest) return `Your ${measure} is lowest on ${lowest.label}s.`;
  if (highest) return `Your ${measure} is highest on ${highest.label}s.`;
  return null;
}

const SLOT_LABEL: Record<StateSlot, string> = {
  morning: 'Morning',
  midday: 'Midday',
  evening: 'Evening',
};

/** Shared axes. A plot's rows must share one, or the dots cannot be compared. */
const RATE_AXIS = {
  min: 0,
  max: 1,
  ticks: [
    [0, '0%'],
    [0.5, '50%'],
    [1, '100%'],
  ] as [number, string][],
};
const SCORE_AXIS = {
  min: 1,
  max: 10,
  ticks: [
    [1, '1'],
    [5.5, '5.5'],
    [10, '10'],
  ] as [number, string][],
};
const CHANGE_AXIS = {
  min: -2,
  max: 2,
  ticks: [
    [-2, '−2'],
    [0, '0'],
    [2, '+2'],
  ] as [number, string][],
};

const CLOCK_AXIS = {
  min: 5 * 60,
  max: 23 * 60,
  ticks: [
    [6 * 60, '06:00'],
    [12 * 60, '12:00'],
    [18 * 60, '18:00'],
  ] as [number, string][],
};

/** Each habit's usual time on one clock, its reminder marked on its own row. */
function timeRows(findings: (Finding & { reminder?: number })[]): ForestRow[] {
  return findings.map((f) => ({
    key: f.id,
    label: f.title,
    estimate: f.estimate,
    figure: f.ready ? (f.figure ?? '') : `${f.n}/${f.needed}`,
    reference: f.reminder,
    details: (f.ready ? [f.precision, f.detail] : [waitingLabel(f), f.gap]).filter(
      (d): d is string => !!d,
    ),
  }));
}

/** A routine's steps as plot rows: none until the step log has seen a run
 *  that began, since a card of empty rows says nothing the strip does not. */
function stepRowsFor(run: RoutineRun): ForestRow[] {
  const rates = stepRates(run);
  return rates.some((f) => f.n > 0) ? findingRows(rates) : [];
}

/**
 * Findings as plot rows: the figure, its range, and, opened, the statement,
 * how sure, and what it was made of. The statement leads because it carries
 * the count the percentage was made from ("6 on 15 of 23"), which the row
 * itself has no room for.
 */
function findingRows(findings: Finding[]): ForestRow[] {
  return findings.map((f) => ({
    key: f.id,
    label: f.title,
    estimate: f.estimate,
    figure: f.ready ? (f.figure ?? '') : `${f.n}/${f.needed}`,
    details: (f.ready ? [f.statement, f.precision, f.detail] : [waitingLabel(f), f.gap]).filter(
      (d): d is string => !!d,
    ),
  }));
}

/**
 * The week as seven estimates on one axis. When an end of the week is named,
 * the other days are drawn quieter so the named one reads first; when nothing
 * is named, all seven are equal, which is the honest picture.
 */
function weekdayRows(profile: WeekdayProfile): ForestRow[] {
  const named = new Set(
    [profile.lowest?.weekday, profile.highest?.weekday].filter((w) => w !== undefined),
  );
  return profile.bars.map((bar) => ({
    key: String(bar.weekday),
    label: bar.label,
    estimate:
      bar.mean !== null && bar.interval
        ? {
            value: bar.mean,
            low: bar.interval.low,
            high: bar.interval.high,
            min: 1,
            max: 10,
            unit: 'score',
          }
        : null,
    figure: bar.mean !== null ? bar.mean.toFixed(1) : '–',
    muted: named.size > 0 && !named.has(bar.weekday),
    details: [
      `${bar.n} day${bar.n === 1 ? '' : 's'}${bar.ready ? '' : ', too few to draw a shape from yet'}`,
    ],
  }));
}

/** This window against the one before, as changes around zero. */
function compareRows(
  rows: WindowComparison[],
  from: ISODateString,
  to: ISODateString,
): ForestRow[] {
  return rows.map((row) => {
    const changed = pooledChangeNote(row.measure, from, to);
    const i = row.deltaInterval;
    const level = !i || (i.low <= 0 && i.high >= 0);
    return {
      key: row.measure,
      label: row.label,
      estimate:
        row.delta !== null && i
          ? { value: row.delta, low: i.low, high: i.high, min: -2, max: 2, unit: 'score' }
          : null,
      figure:
        row.delta === null
          ? '–'
          : level
            ? 'level'
            : `${row.delta > 0 ? '+' : '−'}${Math.abs(row.delta).toFixed(1)}`,
      muted: level,
      details:
        row.delta === null
          ? [`needs ${row.shortfall} more days in the thinner window`]
          : [
              `${row.previous?.toFixed(1)} before, ${row.current?.toFixed(1)} now; the change could run from ${i!.low.toFixed(1)} to ${i!.high.toFixed(1)}.`,
              ...(changed ? [changed] : []),
            ],
    };
  });
}

/**
 * A labelled band inside a view.
 *
 * The three slices of "Patterns" and the two halves of "What you did" are
 * separate questions sharing a page, and without a heading between them a
 * reader scrolling from a weekday chart into a trend line has no way to know
 * the subject changed. The optional note carries whatever caveat belongs to the
 * section rather than to any one card in it.
 */
function Section({
  label,
  note,
  children,
}: {
  label: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text variant="label" color="textMuted">
        {label}
      </Text>
      {note ? (
        <Text variant="caption" color="textMuted" style={styles.headlineDetail}>
          {note}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

/**
 * How to read any of this: the short version, on the page rather than in the
 * repository.
 *
 * Three ideas do most of the work on this screen and none of them is obvious
 * from a card: that a claim waits for its evidence, that an interval is wider
 * than people expect, and that days in a row are weaker evidence than days
 * apart. A reader who does not know the third will read "17% to 90%" as the app
 * being evasive rather than as the month being thin.
 */
function HowToRead() {
  return (
    <View style={styles.howTo}>
      <Text variant="label" color="textMuted">
        How to read this
      </Text>
      <Text variant="caption" color="textMuted" style={styles.howToLine}>
        <Text variant="caption" color="textMuted">
          Nothing is stated below its threshold.
        </Text>{' '}
        Each claim declares how many observations it needs before it may be made at all, and shows
        the wait instead until it has them.
      </Text>
      <Text variant="caption" color="textMuted" style={styles.howToLine}>
        <Text variant="caption" color="textMuted">
          “Consistent with 17% to 49%” is the honest width of a number.
        </Text>{' '}
        It means a month like this one would produce a rate in that range; it does not mean there is
        a 95% chance the answer is in there. Narrow comes from more evidence, not from a better
        month.
      </Text>
      <Text variant="caption" color="textMuted" style={styles.howToLine}>
        <Text variant="caption" color="textMuted">
          Days in a row count for less than days apart.
        </Text>{' '}
        Doing something yesterday makes doing it today more likely, so a month of consecutive days
        carries less information than its count suggests, and the ranges here are widened to match.
      </Text>
      <Text variant="caption" color="textMuted" style={styles.howToLine}>
        <Text variant="caption" color="textMuted">
          A winner has to be separated from the runner-up.
        </Text>{' '}
        The lowest of seven weekdays is the smallest of seven noisy numbers, so it is only named
        when it stands clear of the one next to it.
      </Text>
      {/* The one bias nothing on this page corrects, stated rather than
          adjusted for. Any adjustment would need a model of *why* a day goes
          unrecorded, and a model of that built from the same data it is meant
          to repair is a guess presented as a correction. */}
      <Text variant="caption" color="textMuted" style={styles.howToLine}>
        <Text variant="caption" color="textMuted">
          Averages describe the days that were recorded.
        </Text>{' '}
        Days with nothing in them are not a random sample (they tend to be the harder ones), so a
        mood or energy average leans towards the days you had room to answer. The record view shows
        how many days that leaves out.
      </Text>
    </View>
  );
}

/**
 * The one sentence a view opens with.
 *
 * Takes either a `Finding` (and uses its gated statement) or a sentence
 * directly. When the finding is not ready, the fallback describes what the view
 * *shows* rather than claiming anything, and the wait moves to the small line
 * underneath, so the page never leads with a number it cannot support.
 */
function Headline({
  finding,
  sentence,
  fallback,
  detail,
}: {
  finding?: Finding | null;
  sentence?: string | null;
  fallback?: string;
  detail?: string;
}) {
  const stated = sentence ?? finding?.statement ?? null;
  const under =
    detail ??
    (finding
      ? finding.ready
        ? `${finding.detail ?? ''} Built on ${finding.n} ${finding.unit}.`.trim()
        : `${waitingLabel(finding)} (${finding.n} of ${finding.needed} so far).`
      : undefined);

  return (
    <View style={styles.headline}>
      <Text variant="subheading" style={styles.headlineText}>
        {stated ?? fallback}
      </Text>
      {under ? (
        <Text variant="caption" color="textMuted" style={styles.headlineDetail}>
          {under}
        </Text>
      ) : null}
    </View>
  );
}

/** "Rain, coffee and Sam come up most in your gratitude.", or null when no
 *  source has cleared its threshold yet. */
function writingHeadline(summaries: ReturnType<typeof buildWritingSummaries>): string | null {
  const richest = summaries
    .filter((s) => s.ready && s.themes.length > 0)
    .sort((a, b) => b.themes[0]!.days - a.themes[0]!.days)[0];
  if (!richest) return null;
  const top = richest.themes.slice(0, 3).map((t) => t.term);
  const list =
    top.length > 1 ? `${top.slice(0, -1).join(', ')} and ${top[top.length - 1]}` : top[0];
  // The terms are lowercased for counting, so the sentence has to put its own
  // capital back, otherwise the headline opens mid-word.
  const sentence = `${list} come up most in ${richest.label.toLowerCase()}.`;
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

/**
 * The trend's headline, read off the interval rather than the bare difference.
 *
 * This used to say "0.3 higher than the previous 30 days" for any delta over
 * 0.05, which on a 1–10 self-report is the noise floor several times over, and
 * invited a reader to see a trend in two windows that would differ by that much
 * with nothing having moved. Now: if the interval spans zero, the windows are
 * not told apart, and the sentence says so; if it does not, the direction is
 * stated with how far the gap could plausibly run.
 */
function comparisonSentence(
  rows: ReturnType<typeof buildComparison>,
  measure: Measure,
  days: number,
): string | null {
  const row = rows.find((r) => r.measure === measure);
  if (!row || row.delta == null || !row.deltaInterval) return null;
  const { low, high } = row.deltaInterval;
  if (low <= 0 && high >= 0) {
    return `Your ${measure} is within what two ${days}-day windows would differ by anyway.`;
  }
  const direction = row.delta > 0 ? 'higher' : 'lower';
  const near = Math.min(Math.abs(low), Math.abs(high)).toFixed(1);
  const far = Math.max(Math.abs(low), Math.abs(high)).toFixed(1);
  return `Your ${measure} is ${direction} than the previous ${days} days, by somewhere between ${near} and ${far}.`;
}

const styles = StyleSheet.create({
  unplotted: { marginTop: spacing.md },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.md,
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  viewRow: { gap: spacing.sm, paddingVertical: spacing.md, paddingHorizontal: spacing['2xs'] },
  viewChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing['md+'],
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  measureRow: { marginBottom: spacing.md },
  windowRow: { marginBottom: spacing.lg, gap: spacing.sm },
  windowCaption: { lineHeight: 18 },
  stack: { gap: spacing.md, marginBottom: spacing['2xl'] },
  headline: { gap: spacing.xs, marginBottom: spacing.xs },
  headlineText: { lineHeight: 26 },
  headlineDetail: { lineHeight: 18 },
  aside: { gap: spacing['2xs'], paddingHorizontal: spacing.xs },
  section: { gap: spacing.sm, marginTop: spacing.md },
  // Tiles fill the row and wrap: two abreast on a wide screen, one on a phone.
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  howTo: { gap: spacing.sm, marginBottom: spacing.xl },
  howToLine: { lineHeight: 18 },
  footnote: { marginBottom: spacing.xl, lineHeight: 18 },
  plotNote: { marginTop: spacing.md, lineHeight: 18 },
  plotGroup: { marginTop: spacing.lg },
});

/**
 * The routines view's opening sentence.
 *
 * Leads with whichever routine has the most days behind it and a ready run
 * rate, not with the best or the worst one, which would be a verdict dressed
 * as a summary. Null when nothing has cleared its gate yet, so the view falls
 * back to describing itself.
 */
function routineHeadline(runs: ReturnType<typeof rankedRuns>, findings: Finding[]): string | null {
  for (const run of runs) {
    const adherence = findings.find(
      (f) => f.id === `routine-adherence-${run.routine.id}` && f.ready,
    );
    if (adherence) return `${run.routine.name}: ${adherence.statement}`;
  }
  return null;
}
