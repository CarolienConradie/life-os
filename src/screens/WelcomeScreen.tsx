import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { INVITE_ONLY_MESSAGE } from '@/constants/demo';
import { radius, spacing } from '@/constants/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/hooks/useTheme';
import type { AuthStackParamList } from '@/navigation/types';
import { activateDemo } from '@/utils/activateDemo';

type Nav = NativeStackNavigationProp<AuthStackParamList, 'Welcome'>;

const PILLARS = [
  {
    icon: 'checkmark-circle-outline',
    label: 'Tasks',
    copy: 'Sorted into lists, with a date only if it needs one.',
  },
  { icon: 'repeat-outline', label: 'Habits', copy: 'Tick one off on each day it is due.' },
  { icon: 'time-outline', label: 'Routines', copy: 'Steps you can follow, morning and night.' },
  { icon: 'moon-outline', label: 'Reflection', copy: 'A few lines at the end of the day.' },
] as const;

export function WelcomeScreen() {
  const theme = useTheme();
  const { isWide } = useResponsive();
  const navigation = useNavigation<Nav>();

  return (
    <Screen scroll narrow>
      <View style={[styles.center, isWide && styles.centerDesktop]}>
        <View style={styles.hero}>
          <View style={[styles.mark, { borderColor: theme.colors.accent }]}>
            <View style={[styles.dot, { backgroundColor: theme.colors.accent }]} />
          </View>
          <Text variant="display" heading={1} style={styles.title}>
            Your day,{'\n'}on one page.
          </Text>
          <Text variant="body" color="textSecondary" style={styles.subtitle}>
            LifeOS keeps your tasks, habits, routines and reflections together, on your phone and
            your computer.
          </Text>
        </View>

        <View style={styles.pillars}>
          {PILLARS.map((p) => (
            <View key={p.label} style={styles.pillar}>
              <View style={[styles.pillarIcon, { backgroundColor: theme.colors.accentSoft }]}>
                <Ionicons
                  name={p.icon as keyof typeof Ionicons.glyphMap}
                  size={20}
                  color={theme.colors.accentDeep}
                />
              </View>
              <View style={styles.pillarText}>
                <Text variant="bodyStrong">{p.label}</Text>
                <Text variant="caption" color="textMuted">
                  {p.copy}
                </Text>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.actions}>
          {/* Invite-only: there is no sign-up, so the first action is signing
              in to an account that was created for you. */}
          <Button label="Sign in" onPress={() => navigation.navigate('Auth')} />
          <Text variant="caption" color="textMuted" center testID="welcome-invite-only">
            {INVITE_ONLY_MESSAGE}
          </Text>
          <Button
            label="See it with sample data"
            variant="secondary"
            size="md"
            icon="eye-outline"
            onPress={activateDemo}
            testID="welcome-demo-button"
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: {},
  centerDesktop: {
    maxWidth: 440,
    alignSelf: 'center',
    width: '100%',
    paddingTop: spacing['5xl'],
  },
  hero: { paddingTop: spacing['6xl'], gap: spacing.lg },
  mark: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 18, height: 18, borderRadius: radius.full },
  title: { marginTop: spacing.sm },
  subtitle: { maxWidth: 320 },
  pillars: { marginTop: spacing['5xl'], gap: spacing.xl },
  pillar: { flexDirection: 'row', alignItems: 'center', gap: spacing['md+'] },
  pillarIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillarText: { flex: 1, gap: spacing['2xs'] },
  actions: { marginTop: spacing['6xl'], gap: spacing.sm },
});
