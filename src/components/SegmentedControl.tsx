import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { haptic } from '@/utils/haptics';

import { Text } from './Text';

interface Segment<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  segments: Segment<T>[];
  value: T;
  onChange: (value: T) => void;
}

export function SegmentedControl<T extends string>({
  segments,
  value,
  onChange,
}: SegmentedControlProps<T>) {
  const theme = useTheme();

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.track, { backgroundColor: theme.colors.backgroundDim }]}
    >
      {segments.map((segment) => {
        const active = segment.value === value;
        return (
          <Pressable
            key={segment.value}
            // A segmented control is a tab set: the role makes the group
            // navigable, and `selected` is the only cue that the active
            // segment is active, it is otherwise carried by background alone.
            accessibilityRole="tab"
            accessibilityLabel={segment.label}
            accessibilityState={{ selected: active }}
            aria-selected={active}
            onPress={() => {
              haptic.select();
              onChange(segment.value);
            }}
            style={[
              styles.segment,
              active && {
                backgroundColor: theme.colors.surface,
                ...(theme.shadow.sm as object),
              },
              // E-ink has no shadow to lift the active segment off the track, so
              // it is outlined instead; the rest carry a clear border so the
              // selection doesn't change their height.
              theme.isEink && {
                borderWidth: theme.borderWidth.panel,
                borderColor: active ? theme.colors.text : 'transparent',
              },
            ]}
          >
            <Text
              variant="caption"
              style={{
                fontWeight: '600',
                color: active ? theme.colors.text : theme.colors.textMuted,
              }}
            >
              {segment.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    padding: spacing.xs,
    borderRadius: radius.md,
    gap: spacing.xs,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
  },
});
