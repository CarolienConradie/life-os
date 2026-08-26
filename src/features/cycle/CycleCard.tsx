import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { PHASE_BY_ID } from '@/constants/cycle';
import { radius, spacing } from '@/constants/theme';
import { useCycle } from '@/hooks/useCycle';
import { useTheme } from '@/hooks/useTheme';
import { useCycleStore } from '@/store/cycleStore';
import { todayISO } from '@/utils';

/** Friendly countdown to the next predicted period. */
function nextPeriodLabel(daysUntilNext: number): string {
  if (daysUntilNext > 1) return `Next period in ~${daysUntilNext} days`;
  if (daysUntilNext === 1) return 'Next period ~tomorrow';
  if (daysUntilNext === 0) return 'Period may start today';
  return `Period ~${Math.abs(daysUntilNext)} day${daysUntilNext === -1 ? '' : 's'} late`;
}

/**
 * Dashboard cycle card: where you are in your cycle, a kind phase note, and a
 * heads-up for the next period — so you can prepare and give yourself grace.
 */
export function CycleCard({ onOpen }: { onOpen: () => void }) {
  const theme = useTheme();
  const status = useCycle();
  const loaded = useCycleStore((s) => s.loaded);

  if (!loaded) return null;

  // Empty state — a gentle invitation.
  if (!status.hasData || !status.phase) {
    return (
      <Card onPress={onOpen} padding={18}>
        <View style={styles.row}>
          <View style={[styles.icon, { backgroundColor: theme.colors.accentSoft }]}>
            <Ionicons name="ellipse-outline" size={18} color={theme.colors.accentDeep} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Track your cycle</Text>
            <Text variant="caption" color="textMuted">
              Log your period to see your phase, prepare ahead, and know when to give yourself
              grace.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </View>
      </Card>
    );
  }

  const meta = PHASE_BY_ID[status.phase];
  const today = todayISO();
  const fertileNow =
    !!status.fertileWindow &&
    today >= status.fertileWindow.start &&
    today <= status.fertileWindow.end;
  // Prefer "X days late" over any other status when overdue — that's the
  // most important thing to surface, and stops us saying "on your period"
  // when the user hasn't logged the next start.
  const isLate = status.daysUntilNext != null && status.daysUntilNext < 0;
  const primary = isLate
    ? nextPeriodLabel(status.daysUntilNext!)
    : status.isOnPeriod
      ? `Day ${status.cycleDay} of your period`
      : status.daysUntilNext != null
        ? nextPeriodLabel(status.daysUntilNext)
        : '';

  return (
    <Card onPress={onOpen} padding={18}>
      <View style={styles.row}>
        <View style={[styles.icon, { backgroundColor: meta.color + '22' }]}>
          <Ionicons
            name={meta.icon as keyof typeof Ionicons.glyphMap}
            size={18}
            color={meta.color}
          />
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.titleRow}>
            <Text variant="bodyStrong" style={{ flex: 1 }}>
              {isLate
                ? `${Math.abs(status.daysUntilNext!)} day${status.daysUntilNext === -1 ? '' : 's'} late`
                : `Cycle day ${status.cycleDay} · ${meta.label}`}
            </Text>
            {status.graceLevel !== 'none' && (
              <View style={[styles.badge, { backgroundColor: theme.colors.accentSoft }]}>
                <Ionicons name="heart-outline" size={11} color={theme.colors.accentDeep} />
                <Text variant="caption" color="accentDeep" style={{ fontWeight: '600' }}>
                  Grace
                </Text>
              </View>
            )}
          </View>
          <Text variant="caption" color="textMuted">
            {meta.note}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
      </View>

      <View style={styles.footer}>
        <View style={styles.footItem}>
          <Ionicons name="calendar-outline" size={13} color={theme.colors.textMuted} />
          <Text variant="caption" color="textSecondary">
            {primary}
          </Text>
        </View>
        {fertileNow && (
          <View style={[styles.fertile, { backgroundColor: theme.colors.backgroundDim }]}>
            <Ionicons name="flower-outline" size={12} color={theme.colors.textSecondary} />
            <Text variant="caption" color="textSecondary">
              Fertile window
            </Text>
          </View>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    marginTop: spacing['md+'],
    flexWrap: 'wrap',
  },
  footItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  fertile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
});
