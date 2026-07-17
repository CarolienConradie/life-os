import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { MoodSelector } from '@/components/MoodSelector';
import { ScaleSelector } from '@/components/ScaleSelector';
import { Text } from '@/components/Text';
import {
  affirmationPool,
  DEFAULT_AFFIRMATIONS,
  GRATITUDE_EXAMPLES,
  GRATITUDE_PROMPT,
  GRATITUDE_SLOTS,
  INTENTION_PROMPT,
  INTENTION_SUGGESTIONS,
} from '@/constants/mindset';
import { valueAffirmation } from '@/constants/values';
import { useCompletionFeedback } from '@/hooks/useCompletionFeedback';
import { useTheme } from '@/hooks/useTheme';
import { useAuthStore } from '@/store/authStore';
import { selectTodayMorning, useMorningStore } from '@/store/morningStore';
import { selectOrderedValues, useValuesStore } from '@/store/valuesStore';
import { greeting, haptic } from '@/utils';

type StepId = 'checkin' | 'gratitude' | 'affirmations' | 'intention';

const STEPS: { id: StepId; title: string; subtitle: string }[] = [
  {
    id: 'checkin',
    title: 'How are you?',
    subtitle: 'A quick check-in to start your day with awareness.',
  },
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
  const navigation = useNavigation();
  const { fire: fireFeedback } = useCompletionFeedback();
  const existing = useMorningStore(selectTodayMorning);
  const saveToday = useMorningStore((s) => s.saveToday);

  const profile = useAuthStore((s) => s.profile);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const orderedValues = useValuesStore(selectOrderedValues);
  const favorites = profile?.favoriteAffirmations ?? [];
  const customs = profile?.customAffirmations ?? [];
  const valueAffs = orderedValues.map((v) => valueAffirmation(v.name));
  const pool = affirmationPool(customs, favorites, valueAffs);

  const [stepIndex, setStepIndex] = useState(0);
  const [mood, setMood] = useState<number | null>(existing?.mood ?? null);
  const [energy, setEnergy] = useState(existing?.energy ?? 5);
  const [sleepQuality, setSleepQuality] = useState(existing?.sleepQuality ?? 5);
  const [excitement, setExcitement] = useState(existing?.excitement ?? 5);
  const [morningNote, setMorningNote] = useState(existing?.morningNote ?? '');
  const seedGratitude = () => {
    const base = existing?.gratitudeList ?? [];
    return Array.from({ length: GRATITUDE_SLOTS }, (_, i) => base[i] ?? '');
  };
  const [gratitude, setGratitude] = useState<string[]>(seedGratitude);
  const [intention, setIntention] = useState(existing?.dailyIntention ?? '');
  const [todayFocus, setTodayFocus] = useState(existing?.todayFocus ?? '');
  const [newAffirmation, setNewAffirmation] = useState('');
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
    await saveToday({
      mood: mood ?? undefined,
      energy,
      sleepQuality,
      excitement,
      morningNote: morningNote || undefined,
      gratitudeList: gratitude,
      affirmationsUsed:
        favorites.length > 0 ? favorites : valueAffs.length > 0 ? valueAffs : DEFAULT_AFFIRMATIONS,
      customAffirmations: customs,
      dailyIntention: intention,
      todayFocus: todayFocus || undefined,
    });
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
      edges={['top']}
    >
      <View style={styles.topBar}>
        <IconButton icon="close" onPress={() => navigation.goBack()} />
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
          {greeting()} · Morning mindset
        </Text>
        <Text variant="title" style={styles.title}>
          {step.title}
        </Text>
        <Text variant="serif" color="textSecondary" style={styles.subtitle}>
          {step.subtitle}
        </Text>

        {step.id === 'checkin' && (
          <View style={styles.checkin}>
            <Text variant="bodyStrong" style={styles.checkinLabel}>
              Mood
            </Text>
            <MoodSelector value={mood} onChange={setMood} />

            <View style={styles.scaleRow}>
              <Text variant="body" style={{ width: 80 }}>
                Energy
              </Text>
              <View style={{ flex: 1 }}>
                <ScaleSelector value={energy} onChange={setEnergy} min={1} max={10} />
              </View>
            </View>

            <View style={styles.scaleRow}>
              <Text variant="body" style={{ width: 80 }}>
                Sleep
              </Text>
              <View style={{ flex: 1 }}>
                <ScaleSelector
                  value={sleepQuality}
                  onChange={setSleepQuality}
                  min={1}
                  max={10}
                  color={theme.colors.info}
                />
              </View>
            </View>

            <View style={styles.scaleRow}>
              <Text variant="body" style={{ width: 80 }}>
                Excited
              </Text>
              <View style={{ flex: 1 }}>
                <ScaleSelector
                  value={excitement}
                  onChange={setExcitement}
                  min={1}
                  max={10}
                  color={theme.colors.warning}
                />
              </View>
            </View>

            <Input
              icon="chatbubble-ellipses-outline"
              placeholder="Anything on your mind this morning?"
              value={morningNote}
              onChangeText={setMorningNote}
              multiline
            />
          </View>
        )}

        {step.id === 'gratitude' && (
          <View style={styles.gratitude}>
            {gratitude.map((value, i) => (
              <Input
                key={i}
                icon="leaf-outline"
                placeholder={
                  GRATITUDE_EXAMPLES[i] ? `e.g. ${GRATITUDE_EXAMPLES[i]}` : 'Something good'
                }
                value={value}
                onChangeText={(t) => setGratitudeAt(i, t)}
              />
            ))}
            <Text variant="caption" color="textFaint" style={styles.hint}>
              Big or small. There’s no wrong answer.
            </Text>
          </View>
        )}

        {step.id === 'affirmations' && (
          <View style={styles.affirmations}>
            {pool.map((text) => {
              const fav = favorites.includes(text);
              return (
                <Card key={text} padding={16} style={styles.affirmationCard}>
                  <Text variant="serif" style={styles.affirmationText}>
                    {text}
                  </Text>
                  <Pressable onPress={() => toggleFavorite(text)} hitSlop={8}>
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
              icon="eye-outline"
              placeholder="Today's focus — what matters most?"
              value={todayFocus}
              onChangeText={setTodayFocus}
              multiline
              containerStyle={{ marginTop: 8 }}
            />
          </View>
        )}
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
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { height: 7, borderRadius: 4 },
  skip: { paddingHorizontal: 8 },
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32 },
  kicker: { fontWeight: '600', marginBottom: 8 },
  title: { marginBottom: 8 },
  subtitle: { marginBottom: 28, lineHeight: 28 },
  checkin: { gap: 20 },
  checkinLabel: { marginBottom: 4 },
  scaleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  gratitude: { gap: 12 },
  hint: { marginTop: 4, marginLeft: 2 },
  affirmations: { gap: 10 },
  affirmationCard: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  affirmationText: { flex: 1, lineHeight: 26 },
  addRow: { flexDirection: 'row', marginTop: 4 },
  intention: { gap: 14 },
  suggestLabel: { marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
