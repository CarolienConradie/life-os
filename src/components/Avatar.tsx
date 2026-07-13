import React from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/hooks/useTheme';

import { Text } from './Text';

interface AvatarProps {
  name: string;
  size?: number;
}

/** Initials avatar with the calm accent tint. */
export function Avatar({ name, size = 44 }: AvatarProps) {
  const theme = useTheme();
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <View
      style={[
        styles.base,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: theme.colors.accentSoft,
          borderColor: theme.colors.accent,
        },
      ]}
    >
      <Text variant="subheading" color="accentDeep" style={{ fontSize: size * 0.36 }}>
        {initials || '·'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
});
