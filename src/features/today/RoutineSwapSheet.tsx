import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { routineTotalMinutes } from '@/store/routinesStore';
import type { Routine } from '@/types';

interface RoutineSwapSheetProps {
  /** The routine the user opened the swap menu for, or null when closed. */
  routine: Routine | null;
  /** Every active routine, used to offer the alternatives. */
  routines: Routine[];
  onClose: () => void;
  /** Run this routine instead: records the replacement and opens its player. */
  onPick: (routine: Routine) => void;
  /** Drop the original routine for today entirely. */
  onSkipToday: (routine: Routine) => void;
}

/**
 * "Life happens" escape hatch for a routine on the Today screen.
 *
 * A routine you can only start or ignore is brittle: on a rough morning the
 * honest answer is usually "not this one, the short one", so this offers the
 * configured Plan B first (surfaced by name, not hidden inside the player),
 * then every other routine scheduled today, then skipping outright.
 *
 * Picking an alternative **replaces** the original for the day. It used to only
 * open the other routine's player and leave the schedule untouched, which meant
 * the day's plan still showed the original as waiting, the routine you actually
 * ran never appeared in the day at all, and by the next morning nothing
 * recorded that the swap had happened. Now the original stands down as replaced
 * (not skipped, since the slot *was* used) and the substitute takes it over,
 * carrying the planned time it inherited and the time it actually began.
 */
export function RoutineSwapSheet({
  routine,
  routines,
  onClose,
  onPick,
  onSkipToday,
}: RoutineSwapSheetProps) {
  const theme = useTheme();
  if (!routine) return null;

  const backup = routine.backupRoutineId
    ? (routines.find((r) => r.id === routine.backupRoutineId) ?? null)
    : null;
  const others = routines.filter((r) => r.id !== routine.id && r.id !== backup?.id);

  const subtitle = (r: Routine) => {
    const mins = routineTotalMinutes(r);
    const steps = `${r.steps.length} step${r.steps.length === 1 ? '' : 's'}`;
    return mins > 0 ? `${steps} · about ${mins} min` : steps;
  };

  return (
    <SheetOrModal visible={!!routine} onClose={onClose} title={`Instead of ${routine.name}`} scroll>
      <View style={styles.body}>
        <Text variant="caption" color="textMuted" style={styles.hint}>
          Rough day? Run something else, or let it go. Whatever you pick takes this one’s place in
          today’s plan.
        </Text>

        {backup && (
          <Row
            icon="swap-horizontal"
            iconColor={theme.colors.accent}
            title={backup.name}
            subtitle={`Your Plan B · ${subtitle(backup)}`}
            onPress={() => {
              onClose();
              onPick(backup);
            }}
          />
        )}

        {others.map((r) => (
          <Row
            key={r.id}
            icon="play-outline"
            iconColor={theme.colors.textMuted}
            title={r.name}
            subtitle={subtitle(r)}
            onPress={() => {
              onClose();
              onPick(r);
            }}
          />
        ))}

        {!backup && others.length === 0 && (
          <Text variant="caption" color="textMuted">
            No other routines to switch to yet.
          </Text>
        )}

        <Row
          icon="play-skip-forward-outline"
          iconColor={theme.colors.danger}
          title="Skip today"
          subtitle={`Let ${routine.name} go, and run nothing in its place`}
          onPress={() => {
            onClose();
            onSkipToday(routine);
          }}
        />
      </View>
    </SheetOrModal>
  );
}

function Row({
  icon,
  iconColor,
  title,
  subtitle,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [
        styles.row,
        { borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
        pressed && { opacity: 0.85 },
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: iconColor + '22' }]}>
        <Ionicons name={icon} size={20} color={iconColor} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="caption" color="textMuted" numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing.md },
  hint: { marginTop: -4, marginBottom: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['md+'],
    padding: spacing['md+'],
    borderRadius: radius.md,
    borderWidth: 1,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
