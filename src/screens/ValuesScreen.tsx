import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { CORE_VALUES, VALUES_PROMPT, VALUES_RECOMMENDED, VISION_PROMPT } from '@/constants/values';
import { useTheme } from '@/hooks/useTheme';
import { useAuthStore } from '@/store/authStore';
import { selectOrderedValues, useValuesStore } from '@/store/valuesStore';
import { haptic } from '@/utils';

export function ValuesScreen() {
  const theme = useTheme();
  const navigation = useNavigation();

  const values = useValuesStore(selectOrderedValues);
  const addValue = useValuesStore((s) => s.add);
  const removeValue = useValuesStore((s) => s.remove);

  const profile = useAuthStore((s) => s.profile);
  const updateProfile = useAuthStore((s) => s.updateProfile);

  const [vision, setVision] = useState(profile?.visionStatement ?? '');
  const [custom, setCustom] = useState('');
  const [saving, setSaving] = useState(false);

  const idByName = useMemo(
    () => new Map(values.map((v) => [v.name.toLowerCase(), v.id])),
    [values],
  );
  const isSelected = (name: string) => idByName.has(name.toLowerCase());

  function toggle(name: string) {
    haptic.select();
    const id = idByName.get(name.toLowerCase());
    if (id) removeValue(id);
    else addValue(name);
  }

  function addCustom() {
    const name = custom.trim();
    if (!name) return;
    addValue(name);
    setCustom('');
  }

  async function done() {
    setSaving(true);
    if ((profile?.visionStatement ?? '') !== vision.trim()) {
      await updateProfile({ visionStatement: vision.trim() });
    }
    navigation.goBack();
  }

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          onPress={() => navigation.goBack()}
          accessibilityLabel="Go back"
        />
        <Text variant="title" style={{ flex: 1 }}>
          Values & vision
        </Text>
        <View style={{ width: 40 }} />
      </View>

      <Text variant="body" color="textMuted" style={styles.intro}>
        The foundation of intentional living. Everything else — your goals, habits and days — is in
        service of these.
      </Text>

      {/* Vision */}
      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        Vision
      </Text>
      <Card padding={16} style={styles.block}>
        <Text variant="serif" color="textSecondary" style={styles.prompt}>
          {VISION_PROMPT}
        </Text>
        <Input
          placeholder="e.g. A calm, healthy life built around the people and work I love."
          value={vision}
          onChangeText={setVision}
          multiline
          style={{ height: 80 }}
        />
      </Card>

      {/* Values */}
      <View style={styles.valuesHeader}>
        <Text variant="label" color="textMuted">
          Core values
        </Text>
        <Text variant="caption" color="textFaint">
          {values.length}/{VALUES_RECOMMENDED} suggested
        </Text>
      </View>
      <Text variant="caption" color="textMuted" style={styles.helper}>
        {VALUES_PROMPT}
      </Text>

      {values.length > 0 && (
        <Card padding={12} style={styles.block}>
          {values.map((v, i) => (
            <View
              key={v.id}
              style={[
                styles.selectedRow,
                i > 0 && {
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: theme.colors.borderSoft,
                },
              ]}
            >
              <View style={[styles.rank, { backgroundColor: theme.colors.accentSoft }]}>
                <Text variant="caption" color="accentDeep" style={{ fontWeight: '700' }}>
                  {i + 1}
                </Text>
              </View>
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                {v.name}
              </Text>
              <IconButton
                icon="close"
                size={16}
                color={theme.colors.textFaint}
                onPress={() => removeValue(v.id)}
                accessibilityLabel="Remove value"
              />
            </View>
          ))}
        </Card>
      )}

      <View style={styles.chips}>
        {CORE_VALUES.map((v) => (
          <Chip
            key={v.name}
            label={v.name}
            selected={isSelected(v.name)}
            onPress={() => toggle(v.name)}
          />
        ))}
      </View>

      <View style={styles.customRow}>
        <Input
          containerStyle={{ flex: 1 }}
          icon="add-circle-outline"
          placeholder="Add your own value"
          value={custom}
          onChangeText={setCustom}
          onSubmitEditing={addCustom}
          returnKeyType="done"
          autoCapitalize="words"
        />
      </View>

      {values.length > 0 && (
        <Pressable style={[styles.tieIn, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name="sparkles-outline" size={15} color={theme.colors.accentDeep} />
          <Text variant="caption" color="accentDeep" style={{ flex: 1 }}>
            Your morning affirmations now draw from these values.
          </Text>
        </Pressable>
      )}

      <Button label="Done" onPress={done} loading={saving} style={styles.done} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  intro: { marginBottom: spacing.xl, maxWidth: 360 },
  sectionLabel: { marginBottom: spacing['sm+'], marginLeft: spacing.xs },
  block: { marginBottom: spacing.md, gap: spacing.md },
  prompt: { lineHeight: 26 },
  valuesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    marginLeft: spacing.xs,
  },
  helper: { marginTop: spacing.xs, marginBottom: spacing.md, marginLeft: spacing.xs },
  selectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing['sm+'],
    paddingHorizontal: spacing.xs,
  },
  rank: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.lg },
  customRow: { flexDirection: 'row', marginBottom: spacing.lg },
  tieIn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.xl,
  },
  done: { marginTop: spacing.xs },
});
