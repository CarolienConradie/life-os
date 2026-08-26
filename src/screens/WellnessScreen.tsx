import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { ScaleSelector } from '@/components/ScaleSelector';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import {
  scaleWord,
  WELLNESS_DEFAULT,
  WELLNESS_DIMENSIONS,
  type WellnessDimensionId,
} from '@/constants/wellness';
import { useTheme } from '@/hooks/useTheme';
import { selectTodayCheckIn, useWellnessStore } from '@/store/wellnessStore';
import { haptic } from '@/utils/haptics';

export function WellnessScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const existing = useWellnessStore(selectTodayCheckIn);
  const saveToday = useWellnessStore((s) => s.saveToday);

  const [values, setValues] = useState<Record<WellnessDimensionId, number>>({
    mood: existing?.mood ?? WELLNESS_DEFAULT,
    energy: existing?.energy ?? WELLNESS_DEFAULT,
    focus: existing?.focus ?? WELLNESS_DEFAULT,
    stress: existing?.stress ?? 4,
    sleepQuality: existing?.sleepQuality ?? WELLNESS_DEFAULT,
  });
  const [note, setNote] = useState(existing?.note ?? '');
  const [saving, setSaving] = useState(false);

  function setValue(id: WellnessDimensionId, n: number) {
    setValues((prev) => ({ ...prev, [id]: n }));
  }

  async function save() {
    setSaving(true);
    haptic.success();
    await saveToday({ ...values, note });
    navigation.goBack();
  }

  return (
    <Screen scroll>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text variant="caption" color="accentDeep" style={styles.kicker}>
            Daily check-in
          </Text>
          <Text variant="title">How are you, really?</Text>
          <Text variant="body" color="textMuted" style={styles.sub}>
            A quiet moment to notice. No right answers.
          </Text>
        </View>
        <IconButton
          icon="close"
          tone="soft"
          size={18}
          onPress={() => navigation.goBack()}
          accessibilityLabel="Close"
        />
      </View>

      <View style={styles.list}>
        {WELLNESS_DIMENSIONS.map((dim) => {
          const value = values[dim.id];
          const tone = dim.inverse ? theme.colors.warning : theme.colors.accent;
          return (
            <Card key={dim.id} padding={18} style={styles.dimCard}>
              <View style={styles.dimHead}>
                <View style={[styles.dimIcon, { backgroundColor: tone + '1A' }]}>
                  <Ionicons
                    name={dim.icon as keyof typeof Ionicons.glyphMap}
                    size={17}
                    color={tone}
                  />
                </View>
                <Text variant="subheading" style={{ flex: 1 }}>
                  {dim.label}
                </Text>
                <Text variant="title" style={{ color: tone }}>
                  {value}
                </Text>
              </View>

              <ScaleSelector value={value} onChange={(n) => setValue(dim.id, n)} color={tone} />

              <View style={styles.scaleLabels}>
                <Text variant="caption" color="textFaint">
                  {dim.lowLabel}
                </Text>
                <Text variant="caption" color="textMuted">
                  {scaleWord(value, dim.inverse)}
                </Text>
                <Text variant="caption" color="textFaint">
                  {dim.highLabel}
                </Text>
              </View>
            </Card>
          );
        })}
      </View>

      <View style={styles.noteBlock}>
        <Input
          label="Anything on your mind?"
          placeholder="A word or two for future you (optional)"
          value={note}
          onChangeText={setNote}
          multiline
        />
      </View>

      <Button
        label={existing ? 'Update check-in' : 'Save check-in'}
        onPress={save}
        loading={saving}
      />
      <Text variant="caption" color="textFaint" center style={styles.skip}>
        You can skip this anytime — it’s here when you need it.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingTop: spacing.sm,
    marginBottom: spacing.xl,
    gap: spacing.md,
  },
  kicker: { fontWeight: '600', marginBottom: spacing.xs },
  sub: { marginTop: spacing['xs+'] },
  list: { gap: spacing.md },
  dimCard: { gap: spacing['md+'] },
  dimHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  dimIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scaleLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  noteBlock: { marginTop: spacing.lg, marginBottom: spacing.xl },
  skip: { marginTop: spacing.lg },
});
