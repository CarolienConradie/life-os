import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { relativeDay } from '@/utils';

export type RecurrenceScope = 'occurrence' | 'series';

interface RecurrenceScopeSheetProps {
  /** Open when set; the occurrence date the edit was made from. */
  date: string | null;
  /** What is being changed, for the sheet's title (e.g. "Move Gym session"). */
  title?: string;
  onClose: () => void;
  onPick: (scope: RecurrenceScope) => void;
}

/**
 * Asks whether an edit to a repeating task applies to one occurrence or the
 * whole series.
 *
 * A recurring task is a single record, so every edit silently hit every future
 * occurrence — moving today's session an hour later moved all of them, with no
 * warning and no way back. This is the fork in the road; picking "this
 * occurrence" writes a per-date override instead of touching the series.
 */
export function RecurrenceScopeSheet({ date, title, onClose, onPick }: RecurrenceScopeSheetProps) {
  const theme = useTheme();
  if (!date) return null;

  return (
    <SheetOrModal visible={!!date} onClose={onClose} title={title ?? 'This is a repeating task'}>
      <View style={styles.body}>
        <Text variant="caption" color="textMuted" style={styles.hint}>
          Apply this change to…
        </Text>

        <Row
          icon="today-outline"
          iconColor={theme.colors.accent}
          title={`Only ${relativeDay(date).toLowerCase()}`}
          subtitle="Just this one time — the rest of the series stays as it is"
          onPress={() => onPick('occurrence')}
        />

        <Row
          icon="repeat"
          iconColor={theme.colors.info}
          title="This and all future"
          subtitle="Changes the repeating task itself"
          onPress={() => onPick('series')}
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
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="caption" color="textMuted">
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
