import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { Button } from '@/components/Button';
import { useTheme } from '@/hooks/useTheme';
import { useValuesStore } from '@/store/valuesStore';

/**
 * A gentle, self-dismissing nudge to define core values — the foundation the
 * rest of LifeOS ladders up to. Renders nothing once at least one value is set.
 */
export function ValuesPromptCard({ onOpen }: { onOpen: () => void }) {
  const theme = useTheme();
  const hasValues = useValuesStore((s) => s.values.length > 0);
  const loaded = useValuesStore((s) => s.loaded);

  if (!loaded || hasValues) return null;

  return (
    <Card padding={18} style={styles.wrap}>
      <View style={styles.row}>
        <View style={[styles.icon, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name="compass-outline" size={20} color={theme.colors.accentDeep} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">Start with what matters</Text>
          <Text variant="caption" color="textMuted">
            Define the values you want to live by — your goals and days will ladder up to them.
          </Text>
        </View>
      </View>
      <Button
        label="Define your values"
        variant="secondary"
        size="sm"
        icon="compass-outline"
        fullWidth={false}
        onPress={onOpen}
        style={styles.btn}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  btn: { marginTop: 14, alignSelf: 'flex-start' },
});
