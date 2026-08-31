import { Ionicons } from '@expo/vector-icons';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { EVENING_STATE_VARIABLES, MORNING_STATE_VARIABLES } from '@/constants/dailyState';
import { radius, spacing } from '@/constants/theme';
import { answeredIn, StateCheckInCard, type StateValues } from '@/features';
import { useCompletionFeedback } from '@/hooks/useCompletionFeedback';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { selectStateFor, useDailyStateStore } from '@/store/dailyStateStore';
import { formatDate, isCatchUpDate, todayISO } from '@/utils';

type Nav = NativeStackNavigationProp<AppStackParamList>;
type CheckInRoute = RouteProp<AppStackParamList, 'StateCheckIn'>;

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

  const variables = slot === 'morning' ? MORNING_STATE_VARIABLES : EVENING_STATE_VARIABLES;
  const existing = useDailyStateStore(selectStateFor(targetDate, slot));
  const saveState = useDailyStateStore((s) => s.save);

  const [values, setValues] = useState<StateValues>(() =>
    Object.fromEntries(variables.map((v) => [v.id, existing?.[v.id] ?? null])),
  );
  const [note, setNote] = useState(existing?.note ?? '');
  const [saving, setSaving] = useState(false);

  const answered = answeredIn(variables, values);
  const onChange = (id: string, value: number | null) =>
    setValues((prev) => ({ ...prev, [id]: value }));

  async function save(then?: 'mindset' | 'reflection') {
    setSaving(true);
    fireFeedback(slot === 'morning' ? 'morningComplete' : 'eveningComplete');
    await saveState(slot, { ...values, note: note.trim() || undefined }, targetDate);
    if (then === 'mindset') navigation.replace('MorningMindset', { date: targetDate });
    else if (then === 'reflection') navigation.replace('Reflection', { date: targetDate });
    else navigation.goBack();
  }

  const morning = slot === 'morning';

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
            {isCatchUp ? formatDate(targetDate) : morning ? 'This morning' : 'This evening'}
          </Text>
          <Text variant="title">How are you?</Text>
        </View>
      </View>

      <Text variant="serif" color="textSecondary" style={styles.subtitle}>
        Answer what you can. Skipping a question is a real answer — leave it blank.
      </Text>

      {morning ? (
        <StateCheckInCard variables={variables} values={values} onChange={onChange} />
      ) : (
        <View style={styles.stack}>
          <StateCheckInCard
            heading="Right now"
            variables={variables.slice(0, 4)}
            values={values}
            onChange={onChange}
          />
          <StateCheckInCard
            heading="About today"
            variables={variables.slice(4)}
            values={values}
            onChange={onChange}
          />
        </View>
      )}

      <Text variant="caption" color="textFaint" style={styles.hint}>
        {answered === 0
          ? 'Nothing answered yet — that’s allowed. Blank is recorded as blank.'
          : `${answered} of ${variables.length} answered.`}
      </Text>

      <Input
        icon="chatbubble-ellipses-outline"
        placeholder={
          morning ? 'What’s weighing on you? What do you need today?' : 'Anything worth noting?'
        }
        value={note}
        onChangeText={setNote}
        multiline
      />

      <Button
        label="Save check-in"
        icon="checkmark"
        onPress={() => void save()}
        disabled={saving}
        style={styles.save}
      />

      {/* The door to the longer practice, for the days you want it — offered,
          never required, and never a thing left undone if you close here. */}
      <Pressable
        onPress={() => void save(morning ? 'mindset' : 'reflection')}
        disabled={saving}
        accessibilityRole="button"
        accessibilityLabel={
          morning ? 'Save and continue to morning mindset' : 'Save and continue to reflection'
        }
        style={({ pressed }) => [
          styles.continue,
          { borderColor: theme.colors.border },
          pressed && { opacity: theme.interaction.pressedOpacity },
        ]}
      >
        <Ionicons
          name={morning ? 'sunny-outline' : 'moon-outline'}
          size={16}
          color={theme.colors.accentDeep}
        />
        <Text variant="body" color="accentDeep" style={{ fontWeight: '600' }}>
          {morning ? 'Also write today’s mindset' : 'Also reflect on today'}
        </Text>
        <Ionicons name="arrow-forward" size={15} color={theme.colors.accentDeep} />
      </Pressable>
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
