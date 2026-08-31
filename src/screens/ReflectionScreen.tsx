import { Ionicons } from '@expo/vector-icons';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { StepTransition } from '@/components/StepTransition';
import { Text } from '@/components/Text';
import { EVENING_STATE_VARIABLES } from '@/constants/dailyState';
import { INTENTION_LIVED_OPTIONS } from '@/constants/mindset';
import { radius, spacing } from '@/constants/theme';
import {
  answeredIn,
  DayContextPicker,
  MorningReviewCard,
  StateCheckInCard,
  type StateValues,
} from '@/features';
import { useCompletionFeedback } from '@/hooks/useCompletionFeedback';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { selectStateFor, useDailyStateStore } from '@/store/dailyStateStore';
import { selectContextFor, useDayContextStore } from '@/store/dayContextStore';
import { selectMorningFor, useMorningStore } from '@/store/morningStore';
import { selectReflectionFor, useReflectionStore } from '@/store/reflectionStore';
import type { DayContextKind, IntentionLived } from '@/types';
import { formatDate, formatLongDate, haptic, isCatchUpDate, todayISO } from '@/utils';

type Nav = NativeStackNavigationProp<AppStackParamList>;

type StepId = 'checkin' | 'review' | 'gratitude' | 'tomorrow';

const STEPS: { id: StepId; title: string; subtitle: string }[] = [
  {
    id: 'checkin',
    title: 'How are you now?',
    subtitle: 'Answer what you can. Leaving one blank is a real answer.',
  },
  { id: 'review', title: "Today's review", subtitle: 'Look back on how the day unfolded.' },
  {
    id: 'gratitude',
    title: 'Gratitude & growth',
    subtitle: 'What are you grateful for? What did you learn?',
  },
  { id: 'tomorrow', title: 'Tomorrow', subtitle: 'Set yourself up for a good day ahead.' },
];

export function ReflectionScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const { fire: fireFeedback } = useCompletionFeedback();
  const route = useRoute<RouteProp<AppStackParamList, 'Reflection'>>();
  const today = todayISO();
  // See MorningMindsetScreen: an out-of-window date falls back to today.
  const requested = route.params?.date;
  const targetDate = requested && isCatchUpDate(requested, today) ? requested : today;
  const isCatchUp = targetDate !== today;

  const existing = useReflectionStore(selectReflectionFor(targetDate));
  // Was an intention actually set this morning? "Did you live according to your
  // intention?" is unanswerable on a day you never set one — it asks you to
  // grade yourself against a standard that does not exist, which is the kind of
  // question that makes a reflection feel like an audit. The whole card is
  // hidden in that case rather than shown with a disabled state.
  const morningEntry = useMorningStore(selectMorningFor(targetDate));
  const hasIntention = !!morningEntry?.dailyIntention?.trim();
  const saveToday = useReflectionStore((s) => s.saveToday);
  const existingState = useDailyStateStore(selectStateFor(targetDate, 'evening'));
  const saveState = useDailyStateStore((s) => s.save);
  const dayContext = useDayContextStore(selectContextFor(targetDate));
  const addContext = useDayContextStore((s) => s.add);
  const removeContext = useDayContextStore((s) => s.remove);

  const [stepIndex, setStepIndex] = useState(0);
  // No `?? 5` anywhere: an untouched scale stays null so "not answered" and
  // "answered 5" can never collapse into the same value.
  const [stateValues, setStateValues] = useState<StateValues>(() =>
    Object.fromEntries(EVENING_STATE_VARIABLES.map((v) => [v.id, existingState?.[v.id] ?? null])),
  );
  const [intentionLived, setIntentionLived] = useState<IntentionLived | null>(
    existing?.intentionLived ?? null,
  );
  const [wentWell, setWentWell] = useState(existing?.wentWell ?? '');
  const [challenged, setChallenged] = useState(existing?.challenged ?? '');
  const [gratitude, setGratitude] = useState<string[]>(
    existing?.gratitude?.length ? existing.gratitude : ['', '', ''],
  );
  const [learned, setLearned] = useState(existing?.learned ?? '');
  const [tomorrowNotes, setTomorrowNotes] = useState(existing?.tomorrowNotes ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [saving, setSaving] = useState(false);

  const answeredState = answeredIn(EVENING_STATE_VARIABLES, stateValues);
  const contextKinds = dayContext.map((c) => c.kind);

  // Context is written immediately rather than on completion: it is a fact
  // about the day, not part of the reflection, and it should survive closing
  // the flow half-way.
  function toggleContext(kind: DayContextKind) {
    const existingTag = dayContext.find((c) => c.kind === kind);
    if (existingTag) void removeContext(existingTag.id);
    else void addContext(targetDate, kind);
  }
  const step = STEPS[stepIndex]!;
  const isLast = stepIndex === STEPS.length - 1;

  function setGratitudeAt(i: number, value: string) {
    setGratitude((prev) => prev.map((g, idx) => (idx === i ? value : g)));
  }

  async function complete() {
    setSaving(true);
    fireFeedback('eveningComplete');

    // STATE goes to its own entity; the qualitative review stays on the
    // reflection. `mood` / `energy` are deliberately not passed — the store
    // carries any historical values forward rather than blanking them.
    if (answeredState > 0) {
      await saveState('evening', stateValues, targetDate);
    }

    await saveToday(
      {
        intentionLived,
        wentWell,
        challenged,
        learned,
        gratitude: gratitude.filter((g) => g.trim()),
        tomorrowNotes: tomorrowNotes || undefined,
        note: note || undefined,
      },
      targetDate,
    );
    navigation.goBack();
  }

  function next() {
    if (isLast) {
      void complete();
    } else {
      haptic.light();
      setStepIndex((i) => i + 1);
    }
  }

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: theme.colors.background }]}
      edges={['top']}
    >
      <View style={styles.topBar}>
        <IconButton icon="close" onPress={() => navigation.goBack()} accessibilityLabel="Close" />
        <View style={styles.dots}>
          {STEPS.map((s, i) => (
            <View
              key={s.id}
              style={[
                styles.dot,
                {
                  backgroundColor: i <= stepIndex ? theme.colors.accent : theme.colors.border,
                  width: i === stepIndex ? 22 : 7,
                },
              ]}
            />
          ))}
        </View>
        <Pressable onPress={() => navigation.goBack()} hitSlop={8} style={styles.skip}>
          <Text variant="caption" color="textFaint">
            Close
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text variant="caption" color="accentDeep" style={styles.kicker}>
          {isCatchUp
            ? `Catching up · ${formatDate(targetDate)}`
            : `${formatLongDate()} · Evening reflection`}
        </Text>
        <StepTransition stepKey={step.id} tone="settle">
          <Text variant="title" style={styles.title}>
            {step.title}
          </Text>
          <Text variant="serif" color="textSecondary" style={styles.subtitle}>
            {step.subtitle}
          </Text>

          {step.id === 'checkin' && (
            <View style={styles.stepContent}>
              <StateCheckInCard
                heading="Right now"
                variables={EVENING_STATE_VARIABLES.slice(0, 4)}
                values={stateValues}
                onChange={(id, value) => setStateValues((prev) => ({ ...prev, [id]: value }))}
              />
              <StateCheckInCard
                heading="About today"
                variables={EVENING_STATE_VARIABLES.slice(4)}
                values={stateValues}
                onChange={(id, value) => setStateValues((prev) => ({ ...prev, [id]: value }))}
              />
              <Text variant="caption" color="textFaint" style={styles.hint}>
                {answeredState === 0
                  ? 'Nothing answered yet — that’s allowed. Blank is recorded as blank.'
                  : `${answeredState} of ${EVENING_STATE_VARIABLES.length} answered.`}
              </Text>
            </View>
          )}

          {step.id === 'review' && (
            <View style={styles.stepContent}>
              <MorningReviewCard onStartMorning={() => navigation.navigate('MorningMindset')} />

              {hasIntention && (
                <Card padding={18}>
                  <Text variant="subheading" style={styles.intentionPrompt}>
                    Did you live according to your intention?
                  </Text>
                  <View style={styles.intentionOptions}>
                    {INTENTION_LIVED_OPTIONS.map((opt) => {
                      const active = intentionLived === opt.id;
                      return (
                        <Pressable
                          key={opt.id}
                          onPress={() => {
                            haptic.select();
                            setIntentionLived(active ? null : opt.id);
                          }}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          style={[
                            styles.intentionOption,
                            {
                              backgroundColor: active
                                ? theme.colors.accentSoft
                                : theme.colors.surface,
                              borderColor: active ? theme.colors.accent : theme.colors.border,
                            },
                          ]}
                        >
                          <Ionicons
                            name={opt.icon as keyof typeof Ionicons.glyphMap}
                            size={20}
                            color={active ? theme.colors.accentDeep : theme.colors.textMuted}
                          />
                          <Text
                            variant="caption"
                            color={active ? 'accentDeep' : 'textMuted'}
                            style={{ fontWeight: '600' }}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </Card>
              )}

              <Input
                label="What went well?"
                icon="sunny-outline"
                placeholder="Take a breath, then write..."
                value={wentWell}
                onChangeText={setWentWell}
                multiline
              />
              <Input
                label="What was difficult?"
                icon="thunderstorm-outline"
                placeholder="What challenged you today?"
                value={challenged}
                onChangeText={setChallenged}
                multiline
              />
            </View>
          )}

          {step.id === 'gratitude' && (
            <View style={styles.stepContent}>
              <Text variant="bodyStrong" style={styles.fieldLabel}>
                Grateful for
              </Text>
              {gratitude.map((value, i) => (
                <Input
                  key={i}
                  icon="heart-outline"
                  placeholder={
                    ['Something that made you smile', 'Someone you appreciate', 'A small win'][i] ??
                    'Something good'
                  }
                  value={value}
                  onChangeText={(t) => setGratitudeAt(i, t)}
                />
              ))}

              <Input
                label="What did you learn?"
                icon="bulb-outline"
                placeholder="A lesson from today..."
                value={learned}
                onChangeText={setLearned}
                multiline
              />
            </View>
          )}

          {step.id === 'tomorrow' && (
            <View style={styles.stepContent}>
              <DayContextPicker selected={contextKinds} onToggle={toggleContext} />

              <Input
                label="Notes for tomorrow"
                icon="document-text-outline"
                placeholder="Anything you want to remember..."
                value={tomorrowNotes}
                onChangeText={setTomorrowNotes}
                multiline
              />

              <Input
                label="Anything else"
                placeholder="Let your thoughts settle here..."
                value={note}
                onChangeText={setNote}
                multiline
                style={{ height: 100 }}
              />

              <Pressable
                onPress={() => navigation.navigate('Tabs', { screen: 'Habits' })}
                style={styles.weeklyLink}
                hitSlop={8}
              >
                <Ionicons name="repeat-outline" size={16} color={theme.colors.accentDeep} />
                <Text variant="bodyStrong" color="accentDeep">
                  See your habit rhythm
                </Text>
              </Pressable>
            </View>
          )}
        </StepTransition>
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: theme.colors.border }]}>
        {stepIndex > 0 && (
          <Button
            label="Back"
            variant="ghost"
            size="md"
            fullWidth={false}
            onPress={() => setStepIndex((i) => i - 1)}
          />
        )}
        <View style={{ flex: 1 }}>
          <Button
            label={isLast ? (existing ? 'Update reflection' : 'Complete reflection') : 'Continue'}
            onPress={next}
            loading={saving}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  dots: { flexDirection: 'row', alignItems: 'center', gap: spacing['xs+'] },
  dot: { height: 7, borderRadius: radius.xs },
  skip: { paddingHorizontal: spacing.sm },
  content: { paddingHorizontal: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing['4xl'] },
  kicker: { fontWeight: '600', marginBottom: spacing.sm },
  title: { marginBottom: spacing.sm },
  subtitle: { marginBottom: spacing['3xl'], lineHeight: 28 },
  stepContent: { gap: spacing.lg },
  fieldLabel: { marginBottom: spacing.xs },
  hint: { marginTop: spacing.xs, marginLeft: spacing['2xs'] },
  intentionPrompt: { marginBottom: spacing['md+'] },
  intentionOptions: { flexDirection: 'row', gap: spacing.sm },
  intentionOption: {
    flex: 1,
    alignItems: 'center',
    gap: spacing['xs+'],
    paddingVertical: spacing['md+'],
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  weeklyLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing['xs+'],
    paddingVertical: spacing.sm,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
