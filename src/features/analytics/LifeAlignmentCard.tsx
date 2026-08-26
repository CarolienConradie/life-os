import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { ProgressBar } from '@/components/ProgressBar';
import { ProgressRing } from '@/components/ProgressRing';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { LifeAlignment } from '@/utils/insights';

function interpretation(score: number): string {
  if (score >= 80) return 'Beautifully aligned';
  if (score >= 60) return 'Well aligned';
  if (score >= 40) return 'Finding your rhythm';
  return 'Room to realign';
}

/**
 * The Life Alignment Score — a composite of habit consistency, task completion,
 * mood stability, gratitude consistency and intention alignment. Answers "how
 * aligned are my actions with my mindset," not just "how productive was I."
 */
export function LifeAlignmentCard({ alignment }: { alignment: LifeAlignment }) {
  const theme = useTheme();

  const toneFor = (score: number) =>
    score >= 60 ? theme.colors.accent : score >= 40 ? theme.colors.warning : theme.colors.danger;

  return (
    <Card padding={20}>
      <View style={styles.top}>
        <ProgressRing
          progress={alignment.overall / 100}
          size={104}
          strokeWidth={9}
          color={toneFor(alignment.overall)}
          label={`${alignment.overall}`}
          caption="/ 100"
        />
        <View style={styles.headText}>
          <Text variant="label" color="textMuted">
            Life alignment
          </Text>
          <Text variant="heading">
            {alignment.available ? interpretation(alignment.overall) : 'Getting to know you'}
          </Text>
          <Text variant="caption" color="textMuted">
            {alignment.available
              ? 'How aligned your actions are with your mindset'
              : 'Keep tracking — your score sharpens as data grows'}
          </Text>
        </View>
      </View>

      <View style={styles.components}>
        {alignment.components.map((c) => (
          <View key={c.key} style={styles.component}>
            <View style={styles.componentHead}>
              <Text variant="caption" color="textSecondary">
                {c.label}
              </Text>
              <Text variant="caption" color={c.available ? 'textSecondary' : 'textFaint'}>
                {c.available ? `${Math.round(c.value * 100)}%` : '—'}
              </Text>
            </View>
            <ProgressBar
              progress={c.available ? c.value : 0}
              height={6}
              color={c.available ? toneFor(c.value * 100) : theme.colors.border}
            />
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl },
  headText: { flex: 1, gap: spacing.xs },
  components: { marginTop: spacing.xl, gap: spacing.md },
  component: { gap: spacing['xs+'] },
  componentHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
