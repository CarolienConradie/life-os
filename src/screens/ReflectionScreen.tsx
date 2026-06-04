import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { IconButton } from '@/components/IconButton';
import { MorningReviewCard } from '@/features';
import { useTheme } from '@/hooks/useTheme';
import { useReflectionStore, selectTodayReflection } from '@/store/reflectionStore';
import { INTENTION_LIVED_OPTIONS } from '@/constants/mindset';
import { formatLongDate, haptic } from '@/utils';
import type { IntentionLived } from '@/types';
import type { AppStackParamList } from '@/navigation/types';

type Nav = NativeStackNavigationProp<AppStackParamList>;

const EVENING_PROMPTS = [
  { key: 'wentWell' as const, label: 'What went well today?', icon: 'sunny-outline' },
  { key: 'challenged' as const, label: 'What challenged you?', icon: 'thunderstorm-outline' },
  { key: 'learned' as const, label: 'What did you learn?', icon: 'bulb-outline' },
];

export function ReflectionScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const existing = useReflectionStore(selectTodayReflection);
  const saveToday = useReflectionStore((s) => s.saveToday);

  const [intentionLived, setIntentionLived] = useState<IntentionLived | null>(
    existing?.intentionLived ?? null
  );
  const [fields, setFields] = useState({
    wentWell: existing?.wentWell ?? '',
    challenged: existing?.challenged ?? '',
    learned: existing?.learned ?? '',
  });
  const [note, setNote] = useState(existing?.note ?? '');
  const [saving, setSaving] = useState(false);

  function setField(key: keyof typeof fields, value: string) {
    setFields((prev) => ({ ...prev, [key]: value }));
  }

  async function save() {
    setSaving(true);
    haptic.success();
    await saveToday({ intentionLived, ...fields, note });
    navigation.goBack();
  }

  return (
    <Screen scroll>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text variant="caption" color="accentDeep" style={styles.kicker}>
            {formatLongDate()}
          </Text>
          <Text variant="title">Daily reflection</Text>
        </View>
        <IconButton icon="close" tone="soft" size={18} onPress={() => navigation.goBack()} />
      </View>

      {/* Morning review */}
      <View style={styles.section}>
        <MorningReviewCard onStartMorning={() => navigation.navigate('MorningMindset')} />
      </View>

      {/* Intention alignment */}
      <Card padding={18} style={styles.section}>
        <Text variant="subheading" style={styles.intentionPrompt}>
          Did you live according to your intention today?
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
                style={[
                  styles.intentionOption,
                  {
                    backgroundColor: active ? theme.colors.accentSoft : theme.colors.surface,
                    borderColor: active ? theme.colors.accent : theme.colors.border,
                  },
                ]}
              >
                <Ionicons
                  name={opt.icon as keyof typeof Ionicons.glyphMap}
                  size={20}
                  color={active ? theme.colors.accentDeep : theme.colors.textMuted}
                />
                <Text variant="caption" color={active ? 'accentDeep' : 'textMuted'} style={{ fontWeight: '600' }}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      {/* Evening reflection */}
      <Text variant="label" color="textMuted" style={styles.eveningLabel}>
        Evening reflection
      </Text>
      <View style={styles.form}>
        {EVENING_PROMPTS.map((p) => (
          <Input
            key={p.key}
            label={p.label}
            icon={p.icon as keyof typeof Ionicons.glyphMap}
            placeholder="Take a breath, then write…"
            value={fields[p.key]}
            onChangeText={(t) => setField(p.key, t)}
            multiline
          />
        ))}
        <Input
          label="Anything else"
          placeholder="Let your thoughts settle here…"
          value={note}
          onChangeText={setNote}
          multiline
          style={{ height: 110 }}
        />

        <Button
          label={existing ? 'Update reflection' : 'Save reflection'}
          onPress={save}
          loading={saving}
          style={styles.submit}
        />

        <Pressable
          onPress={() => navigation.navigate('WeeklyReview')}
          style={styles.weeklyLink}
          hitSlop={8}
        >
          <Ionicons name="stats-chart-outline" size={16} color={theme.colors.accentDeep} />
          <Text variant="bodyStrong" color="accentDeep">
            See your weekly review
          </Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', paddingTop: 8, marginBottom: 20, gap: 12 },
  kicker: { fontWeight: '600', marginBottom: 4 },
  section: { marginBottom: 16 },
  intentionPrompt: { marginBottom: 14 },
  intentionOptions: { flexDirection: 'row', gap: 8 },
  intentionOption: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  eveningLabel: { marginBottom: 12, marginLeft: 4 },
  form: { gap: 16 },
  submit: { marginTop: 4 },
  weeklyLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8 },
});
