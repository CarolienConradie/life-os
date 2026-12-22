import Ionicons from '@expo/vector-icons/Ionicons';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { safeEdges } from '@/components/safeEdges';
import { StepTransition } from '@/components/StepTransition';
import { Text } from '@/components/Text';
import {
  affirmationPool,
  GRATITUDE_EXAMPLES,
  GRATITUDE_PROMPT,
  GRATITUDE_SLOTS,
  INTENTION_PROMPT,
  INTENTION_SUGGESTIONS,
} from '@/constants/mindset';
import { radius, spacing } from '@/constants/theme';
import { useBottomPadding } from '@/hooks/useBottomPadding';
import { useCompletionFeedback } from '@/hooks/useCompletionFeedback';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { useAuthStore } from '@/store/authStore';
import { selectMorningFor, useMorningStore } from '@/store/morningStore';
import { formatDate, greeting, haptic, isCatchUpDate, todayISO } from '@/utils';

type StepId = 'gratitude' | 'affirmations' | 'intention';

/**
 * The practice, without the measurement.
 *
 * The state check-in used to be step one here. It is its own screen now
 * (`StateCheckInScreen`): thirty seconds of numbers should not be gated behind
 * — or lost along with — a page of writing you may not have time for. What is
 * left is the part that is genuinely optional, and it no longer prompts or
 * records a skip. You either wrote today or you did not.
 */
const STEPS: { id: StepId; title: string; subtitle: string }[] = [
  { id: 'gratitude', title: 'Gratitude', subtitle: GRATITUDE_PROMPT },
  {
    id: 'affirmations',
    title: 'Affirmations',
    subtitle: 'Read these as your own. Keep the ones that resonate with ♥.',
  },
  { id: 'intention', title: 'Intention', subtitle: INTENTION_PROMPT },
];

export function MorningMindsetScreen() {
  const theme = useTheme();
  const footerPadding = useBottomPadding(spacing.sm);
  const navigation = useNavigation();
  const route = useRoute<RouteProp<AppStackParamList, 'MorningMindset'>>();
  const today = todayISO();
  // A catch-up date is honoured only if it is still inside the window; anything
  // older silently falls back to today rather than writing a date the rest of
  // the app would treat as unreachable.
  const requested = route.params?.date;
  const targetDate = requested && isCatchUpDate(requested, today) ? requested : today;
  const isCatchUp = targetDate !== today;

  const { fire: fireFeedback } = useCompletionFeedback();
  const existing = useMorningStore(selectMorningFor(targetDate));
  const saveToday = useMorningStore((s) => s.saveToday);

  const profile = useAuthStore((s) => s.profile);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const favorites = profile?.favoriteAffirmations ?? [];
  const customs = profile?.customAffirmations ?? [];
  const pool = affirmationPool(customs, favorites);

  const [stepIndex, setStepIndex] = useState(0);
  // Seeded from the stored answers only. There is deliberately no `?? 5`
  // fallback anywhere here: an untouched scale must stay null so "not answered"
  // and "answered 5" never collapse into the same value.
  const seedGratitude = () => {
    const base = existing?.gratitudeList ?? [];
    return Array.from({ length: GRATITUDE_SLOTS }, (_, i) => base[i] ?? '');
  };
  const [gratitude, setGratitude] = useState<string[]>(seedGratitude);
  const [intention, setIntention] = useState(existing?.dailyIntention ?? '');
  const [todayFocus, setTodayFocus] = useState(existing?.todayFocus ?? '');
  const [newAffirmation, setNewAffirmation] = useState('');
  // Affirmations the user actually marked as read in this sitting. Previously
  // `affirmationsUsed` was written as the whole favourites pool regardless, so
  // the "affirmation practised" variable was constant across every day and
  // measured nothing.
  const [affirmationsRead, setAffirmationsRead] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const step = STEPS[stepIndex]!;
  const isLast = stepIndex === STEPS.length - 1;

  function setGratitudeAt(i: number, value: string) {
    setGratitude((prev) => prev.map((g, idx) => (idx === i ? value : g)));
  }

  function toggleFavorite(text: string) {
    haptic.select();
    const next = favorites.includes(text)
      ? favorites.filter((f) => f !== text)
      : [...favorites, text];
    void updateProfile({ favoriteAffirmations: next });
  }

  function toggleRead(text: string) {
    haptic.select();
    setAffirmationsRead((prev) =>
      prev.includes(text) ? prev.filter((t) => t !== text) : [...prev, text],
    );
  }

  function addCustomAffirmation() {
    const text = newAffirmation.trim();
    if (!text || customs.includes(text)) {
      setNewAffirmation('');
      return;
    }
    haptic.light();
    void updateProfile({ customAffirmations: [...customs, text] });
    setNewAffirmation('');
  }

  function addIntentionWord(word: string) {
    haptic.select();
    const parts = intention
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.includes(word)) {
      setIntention(parts.filter((p) => p !== word).join(', '));
    } else {
      setIntention([...parts, word].join(', '));
    }
  }

  async function complete() {
    setSaving(true);
    fireFeedback('morningComplete');

    await saveToday(
      {
        gratitudeList: gratitude,
        // What was actually read, not the pool that was on offer.
        affirmationsUsed: affirmationsRead,
        customAffirmations: customs,
        dailyIntention: intention,
        todayFocus: todayFocus || undefined,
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

  const activeIntentions = intention
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: theme.colors.background }]}
      edges={safeEdges('top')}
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
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.goBack()}
          hitSlop={8}
          style={styles.skip}
        >
          <Text variant="caption" color="textMuted">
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
            : `${greeting()} · Morning mindset`}
        </Text>
        <StepTransition stepKey={step.id} tone="lift">
          <Text variant="title" style={styles.title}>
            {step.title}
          </Text>
          <Text variant="serif" color="textSecondary" style={styles.subtitle}>
            {step.subtitle}
          </Text>

          {step.id === 'gratitude' && (
            <View style={styles.gratitude}>
              {gratitude.map((value, i) => (
                <Input
                  key={i}
                  accessibilityLabel={`Gratitude ${i + 1}`}
                  icon="leaf-outline"
                  placeholder={
                    GRATITUDE_EXAMPLES[i] ? `e.g. ${GRATITUDE_EXAMPLES[i]}` : 'Something good'
                  }
                  value={value}
                  onChangeText={(t) => setGratitudeAt(i, t)}
                />
              ))}
              <Text variant="caption" color="textMuted" style={styles.hint}>
                Big or small. There’s no wrong answer.
              </Text>
            </View>
          )}

          {step.id === 'affirmations' && (
            <View style={styles.affirmations}>
              <Text variant="caption" color="textMuted" style={styles.hint}>
                Tap ○ on the ones you actually read. ♥ keeps one in your rotation.
              </Text>
              {pool.map((text) => {
                const fav = favorites.includes(text);
                const read = affirmationsRead.includes(text);
                return (
                  <Card key={text} padding={16} style={styles.affirmationCard}>
                    <Text variant="serif" style={styles.affirmationText}>
                      {text}
                    </Text>
                    <Pressable
                      onPress={() => toggleRead(text)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={read ? 'Marked as read' : 'Mark as read'}
                      accessibilityState={{ selected: read }}
                      aria-pressed={read}
                    >
                      <Ionicons
                        name={read ? 'checkmark-circle' : 'ellipse-outline'}
                        size={22}
                        color={read ? theme.colors.success : theme.colors.textMuted}
                      />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={fav ? 'Remove from favourites' : 'Add to favourites'}
                      onPress={() => toggleFavorite(text)}
                      hitSlop={8}
                    >
                      <Ionicons
                        name={fav ? 'heart' : 'heart-outline'}
                        size={22}
                        color={fav ? theme.colors.danger : theme.colors.textMuted}
                      />
                    </Pressable>
                  </Card>
                );
              })}
              <View style={styles.addRow}>
                <Input
                  containerStyle={{ flex: 1 }}
                  accessibilityLabel="Your own affirmation"
                  icon="add-circle-outline"
                  placeholder="Write your own affirmation"
                  value={newAffirmation}
                  onChangeText={setNewAffirmation}
                  onSubmitEditing={addCustomAffirmation}
                  returnKeyType="done"
                />
              </View>
              {newAffirmation.trim().length > 0 && (
                <Button
                  label="Add affirmation"
                  variant="secondary"
                  size="sm"
                  icon="add"
                  onPress={addCustomAffirmation}
                />
              )}
            </View>
          )}

          {step.id === 'intention' && (
            <View style={styles.intention}>
              <Input
                accessibilityLabel="Intention"
                icon="compass-outline"
                placeholder="Today, I want to be…"
                value={intention}
                onChangeText={setIntention}
                multiline
              />
              <Text variant="label" color="textMuted" style={styles.suggestLabel}>
                A little inspiration
              </Text>
              <View style={styles.chips}>
                {INTENTION_SUGGESTIONS.map((word) => (
                  <Chip
                    key={word}
                    label={word}
                    selected={activeIntentions.includes(word)}
                    onPress={() => addIntentionWord(word)}
                  />
                ))}
              </View>
              <Input
                label="Today's focus"
                icon="eye-outline"
                placeholder="What matters most?"
                value={todayFocus}
                onChangeText={setTodayFocus}
                multiline
                containerStyle={{ marginTop: spacing.sm }}
              />
            </View>
          )}
        </StepTransition>
      </ScrollView>

      <View
        style={[
          styles.footer,
          { borderTopColor: theme.colors.border, paddingBottom: footerPadding },
        ]}
      >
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
            label={isLast ? 'Complete morning' : 'Continue'}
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
  checkin: { gap: spacing.lg },
  gratitude: { gap: spacing.md },
  hint: { marginTop: spacing.xs, marginLeft: spacing['2xs'] },
  affirmations: { gap: spacing['sm+'] },
  affirmationCard: { flexDirection: 'row', alignItems: 'center', gap: spacing['md+'] },
  affirmationText: { flex: 1, lineHeight: 26 },
  addRow: { flexDirection: 'row', marginTop: spacing.xs },
  intention: { gap: spacing['md+'] },
  suggestLabel: { marginTop: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
