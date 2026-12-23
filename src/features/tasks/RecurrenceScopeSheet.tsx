import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { dayInWords } from '@/utils';

export type RecurrenceScope = 'occurrence' | 'series';

interface RecurrenceScopeSheetProps {
  /** Open when set; the occurrence date the edit was made from. */
  date: string | null;
  /** What is being changed, for the sheet's title (e.g. "Move Gym session"). */
  title?: string;
  /** The edit also changes what only the series has: its date, repeat, tags
   *  or reminder, which apply to the whole series whichever is picked. */
  seriesChangesToo?: boolean;
  /** The two rows' words, when the choice isn't an edit: a delete asks
   *  "skip this one, or delete the series". */
  occurrenceSubtitle?: string;
  seriesTitle?: string;
  seriesSubtitle?: string;
  /** Prefix for the occurrence row: "Only" by default, "Skip" for a delete. */
  occurrenceVerb?: string;
  onClose: () => void;
  onPick: (scope: RecurrenceScope) => void;
}

/**
 * Asks whether an edit to a repeating task applies to one occurrence or the
 * whole series.
 *
 * A recurring task is a single record, so every edit silently hit every future
 * occurrence: moving today's session an hour later moved all of them, with no
 * warning and no way back. This is the fork in the road; picking "this
 * occurrence" writes a per-date override instead of touching the series.
 */
export function RecurrenceScopeSheet({
  date,
  title,
  seriesChangesToo,
  occurrenceSubtitle,
  seriesTitle = 'This and all future',
  seriesSubtitle = 'Changes the repeating task itself',
  occurrenceVerb = 'Only',
  onClose,
  onPick,
}: RecurrenceScopeSheetProps) {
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
          title={`${occurrenceVerb} ${dayInWords(date)}`}
          subtitle={
            occurrenceSubtitle ??
            (seriesChangesToo
              ? 'Just this one time. Its date, repeat, tags and reminder still change for the whole series'
              : 'Just this one time. The rest of the series stays as it is')
          }
          onPress={() => onPick('occurrence')}
        />

        <Row
          icon="repeat"
          iconColor={theme.colors.info}
          title={seriesTitle}
          subtitle={seriesSubtitle}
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
