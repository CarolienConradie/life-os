import { Ionicons } from '@expo/vector-icons';
import React, { memo, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { FadeInView } from '@/components/FadeInView';
import { SectionHeader } from '@/components/SectionHeader';
import { Text } from '@/components/Text';
import { UpNextCard, type UpNextItem } from '@/components/UpNextCard';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

interface UpNextSectionProps {
  items: UpNextItem[];
  collapsedLimit?: number;
}

/**
 * "Up next" section on the Dashboard — the primary object of the redesigned
 * Today screen. Owns its collapse-toggle state so callers don't. Renders up to
 * `collapsedLimit` items by default (6 is intentional: the queue is now the
 * page's operating surface, not a peek behind a hero).
 */
export const UpNextSection = memo(function UpNextSection({
  items,
  collapsedLimit = 6,
}: UpNextSectionProps) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);

  const visible = expanded ? items : items.slice(0, collapsedLimit);
  const hasMore = items.length > collapsedLimit;

  return (
    <FadeInView delay={20} style={styles.section}>
      <SectionHeader title="Up next" />
      <UpNextCard items={visible} />
      {hasMore && (
        <Pressable
          onPress={() => setExpanded((v) => !v)}
          hitSlop={8}
          style={styles.viewMore}
          accessibilityRole="button"
          accessibilityLabel={expanded ? 'Show less' : 'Show more'}
        >
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={14}
            color={theme.colors.accentDeep}
          />
          <Text variant="caption" color="accentDeep" style={{ fontWeight: '600' }}>
            {expanded ? 'Show less' : `View ${items.length - collapsedLimit} more`}
          </Text>
        </Pressable>
      )}
    </FadeInView>
  );
});

const styles = StyleSheet.create({
  section: { marginTop: spacing.xl, gap: spacing.md, paddingBottom: spacing.md },
  viewMore: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'center',
    paddingVertical: spacing.sm,
  },
});
