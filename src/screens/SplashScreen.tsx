import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { useTheme } from '@/hooks/useTheme';
import { Text } from '@/components/Text';
import { config } from '@/constants/config';

/**
 * Brand moment shown while auth state resolves. A single mark that breathes —
 * setting the calm tone before anything else loads.
 */
export function SplashScreen() {
  const theme = useTheme();
  const scale = useRef(new Animated.Value(0.9)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 600,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.spring(scale, { toValue: 1, friction: 7, useNativeDriver: true }),
    ]).start();
  }, [opacity, scale]);

  return (
    <View style={[styles.wrap, { backgroundColor: theme.colors.background }]}>
      <Animated.View style={{ opacity, transform: [{ scale }], alignItems: 'center' }}>
        <View style={[styles.mark, { borderColor: theme.colors.accent }]}>
          <View style={[styles.dot, { backgroundColor: theme.colors.accent }]} />
        </View>
        <Text variant="title" style={styles.title}>
          {config.app.name}
        </Text>
        <Text variant="caption" color="textMuted" center style={styles.tagline}>
          {config.app.tagline}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  mark: {
    width: 72,
    height: 72,
    borderRadius: 24,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  dot: { width: 22, height: 22, borderRadius: 11 },
  title: { letterSpacing: 1 },
  tagline: { marginTop: 8, maxWidth: 240 },
});
