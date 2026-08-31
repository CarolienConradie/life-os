import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { SegmentedControl } from '@/components/SegmentedControl';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import {
  BaselineDetail,
  DayShapeCard,
  FindingCard,
  LoggingCalendarCard,
  MoodOverTimeCard,
  WeekdayProfileCard,
  WindowCompareCard,
} from '@/features';
import { useResearchDataset } from '@/hooks/useResearchDataset';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { useDailyStateStore } from '@/store/dailyStateStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useTasksStore } from '@/store/tasksStore';
import {
  addDays,
  buildComparison,
  buildDayShape,
  buildFindings,
  buildMoodSeries,
  buildWeekdayProfile,
  type DayShapeMeasure,
  todayISO,
  type WeekdayMeasure,
} from '@/utils';

type WindowKey = '14' | '30' | '90';

/** How many days back each window covers. */
const WINDOW_DAYS: Record<WindowKey, number> = { '14': 14, '30': 30, '90': 90 };

/**
 * Analytics — what the log adds up to, and whether it can be trusted yet.
 *
 * Two of the three surfaces in `docs/ANALYTICS-PLAN.md` §1 now live here. They
 * remain different jobs, in a deliberate order:
 *
 *   1. **The instrument.** The shape of a day, what stands out, the week, the
 *      trend, this window against the last.
 *   2. **The audit** (`BaselineDetail`, at the bottom, folded away). Coverage
 *      and per-variable descriptives — whether anything above is safe to read.
 *
 * They were two sibling destinations, which asked the reader to choose between
 * "Analytics" and "Baseline data" before knowing which question they had.
 * Nobody opens an app wanting to audit a dataset; they open it having noticed
 * something and then want to know whether to believe it. That is one page, read
 * top to bottom. History stays separate: it is the log, at one-day grain.
 *
 * The rules that constrain everything on this screen, from the plan:
 *
 * **No relationships between two variables, at any sample size.** Multiple
 * comparisons, autocorrelation between consecutive days, and the same-day
 * leakage in the evening items make them unreadable on a phone; they belong in
 * the exported dataset where the caveats travel with the number.
 *
 * **No recommendations, no targets, no score.** Still baseline. Everything here
 * is drawn to be read, not to be beaten — which is why nothing on the page
 * carries a good/bad colour, and why the only streak shown is the streak of
 * *recording*.
 *
 * **Nothing below its evidence gate.** A finding that cannot yet be made shows
 * the wait, and the wait is drawn as progress toward it.
 */
export function AnalyticsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const theme = useTheme();

  const checkIns = useMoodCheckInStore((s) => s.checkIns);
  const stateEntries = useDailyStateStore((s) => s.entries);
  const habits = useHabitsStore((s) => s.habits);
  const tasks = useTasksStore((s) => s.tasks);

  const [window, setWindow] = useState<WindowKey>('30');
  const [shapeMeasure, setShapeMeasure] = useState<DayShapeMeasure>('energy');
  const [weekdayMeasure, setWeekdayMeasure] = useState<WeekdayMeasure>('mood');
  const [auditOpen, setAuditOpen] = useState(false);

  const today = todayISO();
  const days = WINDOW_DAYS[window];
  const cutoff = addDays(today, -(days - 1));

  const { rows } = useResearchDataset(days);

  const series = useMemo(
    () => buildMoodSeries({ checkIns, state: stateEntries }, { cutoff, today }),
    [checkIns, stateEntries, cutoff, today],
  );

  const dayShape = useMemo(
    () => buildDayShape({ state: stateEntries, moods: checkIns }, shapeMeasure, days, today),
    [stateEntries, checkIns, shapeMeasure, days, today],
  );

  const weekday = useMemo(
    () =>
      buildWeekdayProfile({ state: stateEntries, moods: checkIns }, weekdayMeasure, days, today),
    [stateEntries, checkIns, weekdayMeasure, days, today],
  );

  const comparison = useMemo(
    () => buildComparison({ state: stateEntries, moods: checkIns }, days, today),
    [stateEntries, checkIns, days, today],
  );

  const findings = useMemo(
    () => buildFindings({ state: stateEntries, moods: checkIns, habits, tasks }, days, today),
    [stateEntries, checkIns, habits, tasks, days, today],
  );

  const ready = findings.filter((f) => f.ready).length;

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

      <View style={styles.control}>
        <SegmentedControl<WindowKey>
          value={window}
          onChange={setWindow}
          segments={[
            { value: '14', label: '14 days' },
            { value: '30', label: '30 days' },
            { value: '90', label: '90 days' },
          ]}
        />
      </View>

      {/* The day-arc leads. It is the most legible thing in the dataset — you
          can see your own afternoon in it — and it used to be buried on the
          audit page, which is exactly backwards. */}
      <SectionHeader
        title="The shape of your day"
        caption="Morning, check-ins and evening, on one clock"
      />
      <View style={styles.stack}>
        <DayShapeCard shape={dayShape} measure={shapeMeasure} onMeasureChange={setShapeMeasure} />
      </View>

      <SectionHeader
        title="What stands out"
        caption={
          ready === 0
            ? 'Each one appears as its evidence arrives'
            : `${ready} of ${findings.length} have enough behind them`
        }
      />
      <View style={styles.stack}>
        {findings.length === 0 ? (
          <Card padding={16} style={styles.placeholder}>
            <Text variant="body" color="textSecondary">
              Nothing here yet — by design.
            </Text>
            <Text variant="caption" color="textFaint" style={styles.lead}>
              Findings about your day each need a minimum number of observations before they say
              anything about you rather than about chance. As each one reaches its threshold it
              appears here, with the count it was built from.
            </Text>
          </Card>
        ) : (
          findings.map((f) => <FindingCard key={f.id} finding={f} />)
        )}
      </View>

      <SectionHeader title="Your week" caption="The same measure, sliced by weekday" />
      <View style={styles.stack}>
        <WeekdayProfileCard
          profile={weekday}
          measure={weekdayMeasure}
          onMeasureChange={setWeekdayMeasure}
        />
      </View>

      <SectionHeader title="Over time" caption="Day by day, and against the window before" />
      <View style={styles.stack}>
        <MoodOverTimeCard series={series} />
        <WindowCompareCard rows={comparison} days={days} />
      </View>

      <SectionHeader title="The record itself" caption="What was captured, and what was missed" />
      <View style={styles.stack}>
        <LoggingCalendarCard state={stateEntries} moods={checkIns} />
      </View>

      {/* The audit. Folded away because it answers a question you only have
          once something above has surprised you — but one tap from every number
          it qualifies, rather than a separate page you had to know about. */}
      <Pressable
        onPress={() => setAuditOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: auditOpen }}
        accessibilityLabel="How complete is this picture?"
        style={({ pressed }) => [
          styles.auditToggle,
          {
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface,
          },
          pressed && { opacity: theme.interaction.pressedOpacity },
        ]}
      >
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">How complete is this picture?</Text>
          <Text variant="caption" color="textMuted">
            Coverage and every measure&apos;s distribution — read it before believing anything above
          </Text>
        </View>
        <Ionicons
          name={auditOpen ? 'chevron-up' : 'chevron-down'}
          size={18}
          color={theme.colors.textMuted}
        />
      </Pressable>

      {auditOpen && (
        <View style={styles.audit}>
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

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.md,
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  control: { marginBottom: spacing.md },
  stack: { gap: spacing.md, marginTop: spacing.md, marginBottom: spacing['2xl'] },
  placeholder: { gap: spacing.sm },
  lead: { lineHeight: 18 },
  auditToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing['md+'],
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
  },
  audit: { marginTop: spacing.xl },
  footnote: { marginTop: spacing.xl, marginBottom: spacing.xl, lineHeight: 18 },
});
