import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { SegmentedControl } from '@/components/SegmentedControl';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import {
  AdherenceList,
  BaselineDetail,
  DayShapeCard,
  FindingCard,
  LoggingCalendarCard,
  MoodOverTimeCard,
  PlainLanguageCard,
  RoutineRunCard,
  WeekdayProfileCard,
  WindowCompareCard,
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
import type { WeekdayProfile } from '@/utils';
import {
  addDays,
  buildComparison,
  buildDayShape,
  buildFindings,
  buildMoodSeries,
  buildRitualFindings,
  buildRoutineFindings,
  buildWeekdayProfile,
  buildWritingSummaries,
  type Finding,
  rankedRuns,
  thinnestWeekdayLabel,
  todayISO,
  waitingLabel,
  weekdayOverlapNote,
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

type ViewKey = 'findings' | 'day' | 'week' | 'trend' | 'doing' | 'routines' | 'words' | 'record';

/** The views that are *about* a measure. The rest — what you did, what you
 *  wrote, what was recorded — have no measure to be about. */
const MEASURE_VIEWS = new Set<ViewKey>(['findings', 'day', 'week', 'trend']);

const VIEWS: { key: ViewKey; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'findings', label: 'What stands out', icon: 'search-outline' },
  { key: 'day', label: 'Your day', icon: 'time-outline' },
  { key: 'week', label: 'Your week', icon: 'calendar-outline' },
  { key: 'trend', label: 'Over time', icon: 'trending-up-outline' },
  { key: 'doing', label: 'What you did', icon: 'checkmark-circle-outline' },
  { key: 'routines', label: 'Your routines', icon: 'repeat-outline' },
  { key: 'words', label: 'In your words', icon: 'chatbubble-ellipses-outline' },
  { key: 'record', label: 'The record', icon: 'documents-outline' },
];

/**
 * Analytics — one question at a time.
 *
 * The first version of this screen put everything it could compute on one
 * page: an arc, eight finding cards, a weekday chart, a trend, a comparison, a
 * heatmap and the whole baseline audit, top to bottom. Every part of it was
 * true and the sum was unreadable — a wall you scroll past rather than a thing
 * you read. Volume is not depth.
 *
 * So the page asks you to *choose*, twice, and then says one thing:
 *
 *   1. **A view** — the day's shape, the week's shape, the trend, what you
 *      actually did, what you wrote, or the record behind all of it.
 *   2. **A measure**, on the three views that are about one — mood, energy or
 *      stress. It carries between them, so "how is my energy" stays the subject
 *      while you look at it three ways, and it is absent from the views that
 *      never read it rather than sitting there implying otherwise.
 *
 * Each view opens with **one sentence in plain language** and then the single
 * chart that sentence came from. The n, the gates and the caveats are still
 * there, underneath, in small type — a claim built on six observations must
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
  const [view, setView] = useState<ViewKey>('findings');

  const today = todayISO();
  const days = WINDOW_DAYS[window];
  const cutoff = addDays(today, -(days - 1));

  const { rows } = useResearchDataset(days);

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
  const ritualFindings = useMemo(
    () => buildRitualFindings(ritualSkips, days, today),
    [ritualSkips, days, today],
  );

  const findingById = (id: string) => findings.find((f) => f.id === id) ?? null;
  const habitFindings = findings.filter((f) => f.id.startsWith('habit-adherence-'));
  const statementFindings = findings.filter((f) => !f.id.startsWith('habit-adherence-'));
  // Counted over what this view actually lists: the habit findings have their
  // own list under "What you did", and including them made the headline claim
  // eight findings on a page showing three.
  const readyCount = statementFindings.filter((f) => f.ready).length;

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
    if (view === 'routines') return routineFindings;
    if (view === 'doing') return habitFindings;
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
          <Text variant="title">Analytics</Text>
          <Text variant="caption" color="textMuted">
            What the log adds up to
          </Text>
        </View>
      </View>

      {/* The view comes first — it is the question. The measure follows it, and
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
          above the view chips, which implied it governed all six — so "What you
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
      </View>

      {view === 'findings' && (
        <View style={styles.stack}>
          <Headline
            sentence={
              readyCount > 0
                ? `${readyCount} of ${statementFindings.length} findings have enough behind them.`
                : null
            }
            fallback="Each finding appears as its evidence arrives."
            detail="Every claim carries the number of observations it was built from, and none is made below its threshold — the wait is shown instead, as a ring filling toward it. Per-habit adherence has its own list under What you did."
          />
          <PlainLanguageCard summary={phrased} loading={phrasing} />
          {/* The three findings about *you*. Per-habit adherence is a list of
              its own under "What you did": five habit cards here was the wall
              this screen was rebuilt to remove. */}
          {statementFindings.map((f) => (
            <FindingCard key={f.id} finding={f} />
          ))}
        </View>
      )}

      {view === 'day' && (
        <View style={styles.stack}>
          <Headline
            finding={findingById('low-point')}
            fallback={`Where your ${measure} sits through the day.`}
          />
          <DayShapeCard
            shape={dayShape}
            measure={measure}
            onMeasureChange={setMeasure}
            showMeasureControl={false}
          />
          <Aside finding={findingById('slot-drift')} />
        </View>
      )}

      {view === 'week' && (
        <View style={styles.stack}>
          <Headline
            sentence={weekdayHeadline(weekday, measure)}
            fallback={`How your ${measure} sits across the week.`}
            detail={
              weekday.nameable
                ? (weekdayOverlapNote(weekday) ??
                  `Across ${weekday.n} days. A weekday is named only once each has six behind it and stands clear of the next.`)
                : `Needs six of every weekday before a highest or lowest day can be named — thinnest so far: ${thinnestWeekdayLabel(weekday)}.`
            }
          />
          <WeekdayProfileCard
            profile={weekday}
            measure={measure}
            onMeasureChange={setMeasure}
            showMeasureControl={false}
          />
        </View>
      )}

      {view === 'trend' && (
        <View style={styles.stack}>
          <Headline
            sentence={comparisonSentence(comparison, measure, days)}
            fallback="Not enough of the window before this one to compare yet."
          />
          <WindowCompareCard rows={comparison} days={days} />
          <MoodOverTimeCard series={series} />
        </View>
      )}

      {view === 'doing' && (
        <View style={styles.stack}>
          <Headline
            finding={findingById('task-latency')}
            fallback="How habits and tasks actually landed."
          />
          <PlainLanguageCard summary={phrased} loading={phrasing} />
          <AdherenceList findings={habitFindings} />
        </View>
      )}

      {view === 'routines' && (
        <View style={styles.stack}>
          <Headline
            sentence={routineHeadline(routineRuns, routineFindings)}
            fallback="How your routines actually ran — and when they began."
            detail="A run rate, a start time and a stopping point per routine, each gated on its own evidence. Starting and finishing are counted as separate questions: showing up and getting to the end are different problems. Replaced days are counted apart from skipped ones — the slot was used, by something else."
          />
          <PlainLanguageCard summary={phrased} loading={phrasing} />
          {routineRuns.length === 0 ? (
            <Text variant="body" color="textMuted" style={styles.footnote}>
              No routines scheduled in this window.
            </Text>
          ) : (
            routineRuns.map((run) => (
              <RoutineRunCard
                key={run.routine.id}
                name={run.routine.name}
                days={run.days}
                findings={routineFindings.filter((f) => f.id.endsWith(run.routine.id))}
              />
            ))
          )}
        </View>
      )}

      {view === 'words' && (
        <View style={styles.stack}>
          <Headline
            sentence={writingHeadline(writing)}
            fallback="What you have written, counted — not interpreted."
            detail="Recurring words, counted in days rather than mentions: writing something three times in one entry is one day. Nothing here is read for meaning or turned into advice; a count cannot moralise, which is the point."
          />
          {writing.map((summary) => (
            <WritingThemesCard key={summary.source} summary={summary} />
          ))}
        </View>
      )}

      {view === 'record' && (
        <View style={styles.stack}>
          {/* Coverage *is* the headline here. "Everything above is only as
              readable as the days behind it" was a true sentence that carried
              no number; the finding carries the number and keeps the sentence
              underneath for the window that cannot support one yet. */}
          <Headline
            finding={findingById('coverage')}
            fallback="Everything above is only as readable as the days behind it."
          />
          {/* Follows the window control, in whole weeks — a calendar that
              ignored it was the one card on the page showing a different
              stretch of time from the rest. */}
          <LoggingCalendarCard state={stateEntries} moods={checkIns} weeks={Math.ceil(days / 7)} />
          {/* A day stood down is not a day missed, and this is the only place
              the app says which was which. A full card rather than an aside:
              the aside drops the title, and three of these read as three
              unattributed sentences about an unnamed ritual. No card when
              nothing was stood down — the absence of a decision is not a
              finding. */}
          {ritualFindings.map((f) => (
            <FindingCard key={f.id} finding={f} />
          ))}
          <BaselineDetail rows={rows} />
        </View>
      )}

      <Text variant="caption" color="textFaint" style={styles.footnote}>
        Every figure here describes what was recorded, and nothing more. Relationships between
        variables — whether one thing moves with another — are not shown at any sample size; they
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

/**
 * The one sentence a view opens with.
 *
 * Takes either a `Finding` (and uses its gated statement) or a sentence
 * directly. When the finding is not ready, the fallback describes what the view
 * *shows* rather than claiming anything, and the wait moves to the small line
 * underneath — so the page never leads with a number it cannot support.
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
        : `${waitingLabel(finding)} — ${finding.n} of ${finding.needed} so far.`
      : undefined);

  return (
    <View style={styles.headline}>
      <Text variant="subheading" style={styles.headlineText}>
        {stated ?? fallback}
      </Text>
      {under ? (
        <Text variant="caption" color="textFaint" style={styles.headlineDetail}>
          {under}
        </Text>
      ) : null}
    </View>
  );
}

/** A second, quieter finding under a view's main chart. */
function Aside({ finding }: { finding: Finding | null }) {
  if (!finding) return null;
  return (
    <View style={styles.aside}>
      <Text variant="body" color={finding.ready ? 'textSecondary' : 'textFaint'}>
        {finding.ready ? finding.statement : `${finding.title}: ${waitingLabel(finding)}.`}
      </Text>
      {finding.ready && finding.detail ? (
        <Text variant="caption" color="textFaint">
          {finding.detail}
        </Text>
      ) : null}
    </View>
  );
}

/** "Rain, coffee and Sam come up most in your gratitude." — or null when no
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
  // capital back — otherwise the headline opens mid-word.
  const sentence = `${list} come up most in ${richest.label.toLowerCase()}.`;
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

/** "Your energy is 0.3 higher than the previous 30 days." — or null below the gate. */
function comparisonSentence(
  rows: ReturnType<typeof buildComparison>,
  measure: Measure,
  days: number,
): string | null {
  const row = rows.find((r) => r.measure === measure);
  if (!row || row.delta == null) return null;
  if (Math.abs(row.delta) < 0.05) {
    return `Your ${measure} is level with the previous ${days} days.`;
  }
  const direction = row.delta > 0 ? 'higher' : 'lower';
  return `Your ${measure} is ${Math.abs(row.delta).toFixed(1)} ${direction} than the previous ${days} days.`;
}

const styles = StyleSheet.create({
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
  windowRow: { marginBottom: spacing.lg },
  stack: { gap: spacing.md, marginBottom: spacing['2xl'] },
  headline: { gap: spacing.xs, marginBottom: spacing.xs },
  headlineText: { lineHeight: 26 },
  headlineDetail: { lineHeight: 18 },
  aside: { gap: spacing['2xs'], paddingHorizontal: spacing.xs },
  footnote: { marginBottom: spacing.xl, lineHeight: 18 },
});

/**
 * The routines view's opening sentence.
 *
 * Leads with whichever routine has the most days behind it and a ready run
 * rate — not with the best or the worst one, which would be a verdict dressed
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
