import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { SegmentedControl } from '@/components/SegmentedControl';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { FindingCard, MoodOverTimeCard } from '@/features';
import type { AppStackParamList } from '@/navigation/types';
import { useDailyStateStore } from '@/store/dailyStateStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useTasksStore } from '@/store/tasksStore';
import { addDays, buildFindings, buildMoodSeries, todayISO } from '@/utils';

type WindowKey = '7' | '14' | '30' | 'all';

/** How many days back each window covers. `all` is unbounded. */
const WINDOW_DAYS: Record<WindowKey, number | null> = { '7': 7, '14': 14, '30': 30, all: null };

/**
 * Analytics — what the log adds up to.
 *
 * The third of three surfaces, and the only one that will ever state a
 * *finding*:
 *
 *   - **History** is the log. What happened, day by day.
 *   - **Analytics** (here) is the instrument. What the log adds up to.
 *   - **Baseline** is the audit. Whether the dataset is trustworthy yet.
 *
 * What this screen will not do, per `docs/ANALYTICS-PLAN.md`:
 *
 * **No relationships between two variables, at any sample size.** Not
 * squeamishness — three specific defects. Scanning many variable pairs
 * manufactures a false positive by construction; consecutive days of
 * self-report are autocorrelated, so every n is smaller than it looks; and the
 * evening items summarise the day just lived, so relating them to that same
 * day's behaviour restates one fact twice. Those belong in the notebook, where
 * the caveats can travel with the number.
 *
 * **No recommendations, no targets, no score.** Still baseline. A suggestion
 * drawn from these measurements would change the behaviour they measure.
 *
 * **Nothing below its evidence gate.** Findings declare the sample they need
 * (`utils/analytics/gate.ts`) and show the wait — "needs 9 more days" — rather
 * than appearing quietly once they happen to clear the bar.
 */
export function AnalyticsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();

  const checkIns = useMoodCheckInStore((s) => s.checkIns);
  const stateEntries = useDailyStateStore((s) => s.entries);
  const habits = useHabitsStore((s) => s.habits);
  const tasks = useTasksStore((s) => s.tasks);

  const [window, setWindow] = useState<WindowKey>('30');

  const today = todayISO();
  const windowDays = WINDOW_DAYS[window];
  const cutoff = windowDays === null ? null : addDays(today, -(windowDays - 1));

  const series = useMemo(
    () => buildMoodSeries({ checkIns, state: stateEntries }, { cutoff, today }),
    [checkIns, stateEntries, cutoff, today],
  );

  // `all` is unbounded on screen; the builders take a day count, so it becomes
  // a decade — long enough to be every row anyone has, without an unbounded
  // loop over dates.
  const findingDays = windowDays ?? 3650;
  const findings = useMemo(
    () =>
      buildFindings({ state: stateEntries, moods: checkIns, habits, tasks }, findingDays, today),
    [stateEntries, checkIns, habits, tasks, findingDays, today],
  );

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
            { value: '7', label: '7 days' },
            { value: '14', label: '14 days' },
            { value: '30', label: '30 days' },
            { value: 'all', label: 'All' },
          ]}
        />
      </View>

      <View style={styles.stack}>
        <MoodOverTimeCard series={series} />
      </View>

      <SectionHeader title="Findings" caption="Stated only once there is enough to state" />
      <View style={styles.stack}>
        {findings.length === 0 ? (
          <Card padding={16} style={styles.placeholder}>
            <Text variant="body" color="textSecondary">
              Nothing here yet — by design.
            </Text>
            <Text variant="caption" color="textFaint" style={{ lineHeight: 18 }}>
              Findings about your day — when a measure tends to sit lowest, which habits lapse and
              when, how long a task usually waits — each need a minimum number of observations
              before they say anything about you rather than about chance. As each one reaches its
              threshold it appears here, with the count it was built from.
            </Text>
          </Card>
        ) : (
          // Findings below their gate are rendered too, showing the wait rather
          // than a blank — an absent finding and an unsupported one are
          // different things, and the reader should be able to tell them apart.
          findings.map((f) => <FindingCard key={f.id} finding={f} />)
        )}
      </View>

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
  control: { marginBottom: spacing.xl },
  stack: { gap: spacing.md, marginTop: spacing.md, marginBottom: spacing['2xl'] },
  placeholder: { gap: spacing.sm },
  footnote: { marginTop: spacing.md, marginBottom: spacing.xl, lineHeight: 18 },
});
