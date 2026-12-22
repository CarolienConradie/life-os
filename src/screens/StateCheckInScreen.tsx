import Ionicons from '@expo/vector-icons/Ionicons';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import {
  EVENING_STATE_VARIABLES,
  MIDDAY_STATE_VARIABLES,
  MOMENTARY_STATE_VARIABLES,
  MORNING_STATE_VARIABLES,
  type StateVariable,
} from '@/constants/dailyState';
import { radius, spacing } from '@/constants/theme';
import { answeredIn, StateCheckInCard, type StateValues } from '@/features';
import { useAnswerTimer } from '@/hooks/useAnswerTimer';
import { useCompletionFeedback } from '@/hooks/useCompletionFeedback';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { selectStateFor, useDailyStateStore } from '@/store/dailyStateStore';
import type { StateSlot } from '@/types';
import { formatDate, isCatchUpDate, todayISO } from '@/utils';

type Nav = NativeStackNavigationProp<AppStackParamList>;
type CheckInRoute = RouteProp<AppStackParamList, 'StateCheckIn'>;

/**
 * What each slot asks, and what it calls itself.
 *
 * Kept as one table because the three prompts have to stay the same screen.
 * They used to diverge: morning and evening opened this, while the midday
 * reminder opened the separate mood check-in — a different set of questions
 * writing to a different table, under a button that also said "Check in".
 */
const SLOT_VARIABLES: Record<StateSlot, StateVariable[]> = {
  morning: MORNING_STATE_VARIABLES,
  midday: MIDDAY_STATE_VARIABLES,
  evening: EVENING_STATE_VARIABLES,
};

const SLOT_COPY: Record<StateSlot, { when: string; note: string }> = {
  morning: {
    when: 'This morning',
    note: 'What\u2019s weighing on you? What do you need today?',
  },
  midday: {
    when: 'Right now',
    note: 'Anything worth noting about the day so far?',
  },
  evening: {
    when: 'This evening',
    note: 'Anything worth noting?',
  },
};

/**
 * The daily state check-in, on its own.
 *
 * This used to be step one of a four-step ritual, with gratitude, affirmations
 * and an intention behind it — which made the cheapest and most valuable part
 * of the day's record hostage to the most expensive. On a morning with no time
 * or no appetite for journalling you skipped the whole thing, and the numbers
 * went with it. The brief already notes that skipped days are disproportionately
 * the hard ones, so the bundle was losing exactly the observations worth most.
 *
 * Now it is one screen, one save, thirty seconds. The practices
 * (`MorningMindsetScreen`, `ReflectionScreen`) are separate and optional, and
 * the link at the bottom carries you into them for the days you want both.
 *
 * The store's rule holds throughout: an unanswered measure is stored as `null`
 * and stays `null`. There is no default, no mid-scale fallback, and answering
 * nothing at all is a legitimate way to finish.
 */
export function StateCheckInScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const route = useRoute<CheckInRoute>();
  const { fire: fireFeedback } = useCompletionFeedback();

  const slot = route.params.slot;
  const today = todayISO();
  // A catch-up date is honoured only while it is still inside the window;
  // anything older falls back to today rather than writing a date the rest of
  // the app treats as unreachable.
  const requested = route.params.date;
  const targetDate = requested && isCatchUpDate(requested, today) ? requested : today;
  const isCatchUp = targetDate !== today;

  // One screen for all three prompts. The midday slot asks the momentary block
  // and nothing else — see `constants/dailyState.ts` for why.
  const variables = SLOT_VARIABLES[slot];
  const existing = useDailyStateStore(selectStateFor(targetDate, slot));
  const saveState = useDailyStateStore((s) => s.save);

  const [values, setValues] = useState<StateValues>(() =>
    Object.fromEntries(variables.map((v) => [v.id, existing?.[v.id] ?? null])),
  );
  const [note, setNote] = useState(existing?.note ?? '');
  const [saving, setSaving] = useState(false);
  // Time spent answering, for the response-quality audit. Captured raw; what
  // counts as too fast or too slow is the analysis's call, not this screen's.
  const answerTime = useAnswerTimer();

  const answered = answeredIn(variables, values);
  const onChange = (id: string, value: number | null) =>
    setValues((prev) => ({ ...prev, [id]: value }));

  async function save(then?: 'mindset' | 'reflection') {
    setSaving(true);
    // One event for all three slots: the same act should not feel different
    // depending on the time of day it was prompted at.
    fireFeedback('checkInComplete');
    await saveState(
      slot,
      { ...values, note: note.trim() || undefined, durationMs: answerTime() },
      targetDate,
    );
    if (then === 'mindset') navigation.replace('MorningMindset', { date: targetDate });
    else if (then === 'reflection') navigation.replace('Reflection', { date: targetDate });
    else navigation.goBack();
  }

  const copy = SLOT_COPY[slot];
  // The optional practice each slot opens onto. Midday has none — the middle of
  // the day is the one prompt with nothing longer behind it, which is most of
  // why it is worth asking at all.
  const practice =
    slot === 'morning'
      ? ({
          then: 'mindset',
          icon: 'sunny-outline',
          label: 'Also write today\u2019s mindset',
        } as const)
      : slot === 'evening'
        ? ({ then: 'reflection', icon: 'moon-outline', label: 'Also reflect on today' } as const)
        : null;

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton
          icon="close"
          tone="soft"
          size={18}
          onPress={() => navigation.goBack()}
          accessibilityLabel="Close"
        />
        <View style={{ flex: 1 }}>
          <Text variant="caption" color="textMuted">
            {isCatchUp ? formatDate(targetDate) : copy.when}
          </Text>
          <Text variant="title">How are you?</Text>
        </View>
      </View>

      <Text variant="serif" color="textSecondary" style={styles.subtitle}>
        Answer what you can. Skipping a question is a real answer, so leave it blank.
      </Text>

      {/* Only the evening asks a retrospective half, so only the evening is
          split into two cards. */}
      {slot === 'evening' ? (
        <View style={styles.stack}>
          <StateCheckInCard
            heading="Right now"
            variables={variables.slice(0, MOMENTARY_STATE_VARIABLES.length)}
            values={values}
            onChange={onChange}
          />
          <StateCheckInCard
            heading="About today"
            variables={variables.slice(MOMENTARY_STATE_VARIABLES.length)}
            values={values}
            onChange={onChange}
          />
        </View>
      ) : (
        <StateCheckInCard variables={variables} values={values} onChange={onChange} />
      )}

      <Text variant="caption" color="textMuted" style={styles.hint}>
        {answered === 0
          ? 'Nothing answered yet, and that’s allowed. Blank is recorded as blank.'
          : `${answered} of ${variables.length} answered.`}
      </Text>

      <Input
        label="Note"
        icon="chatbubble-ellipses-outline"
        placeholder={copy.note}
        value={note}
        onChangeText={setNote}
        multiline
      />

      <Button
        label="Save check-in"
        icon="checkmark"
        testID="checkin-save"
        onPress={() => void save()}
        disabled={saving}
        style={styles.save}
      />

      {/* The door to the longer practice, for the days you want it — offered,
          never required, and never a thing left undone if you close here. */}
      {practice ? (
        <Pressable
          onPress={() => void save(practice.then)}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel={`Save and continue to ${
            practice.then === 'mindset' ? 'morning mindset' : 'reflection'
          }`}
          style={({ pressed }) => [
            styles.continue,
            { borderColor: theme.colors.border },
            pressed && { opacity: theme.interaction.pressedOpacity },
          ]}
        >
          <Ionicons name={practice.icon} size={16} color={theme.colors.accentDeep} />
          <Text variant="body" color="accentDeep" style={{ fontWeight: '600' }}>
            {practice.label}
          </Text>
          <Ionicons name="arrow-forward" size={15} color={theme.colors.accentDeep} />
        </Pressable>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingTop: spacing.sm,
    marginBottom: spacing.md,
  },
  subtitle: { marginBottom: spacing.lg },
  stack: { gap: spacing.lg },
  hint: { marginTop: spacing.md, marginBottom: spacing.md },
  save: { marginTop: spacing.lg },
  continue: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    marginBottom: spacing['2xl'],
    paddingVertical: spacing['md+'],
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
