import React from 'react';
import { Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Divider } from '@/components/Divider';
import { IconButton } from '@/components/IconButton';
import { SegmentedControl } from '@/components/SegmentedControl';
import { useTheme } from '@/hooks/useTheme';
import { useSettingsStore } from '@/store/settingsStore';
import { useAuthStore } from '@/store/authStore';
import { config } from '@/constants/config';
import type { ThemeMode } from '@/constants/theme';
import type { AppStackParamList } from '@/navigation/types';

type Nav = NativeStackNavigationProp<AppStackParamList>;

export function SettingsScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const settings = useSettingsStore();
  const signOut = useAuthStore((s) => s.signOut);

  function confirmSignOut() {
    Alert.alert('Sign out', 'You can sign back in anytime.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => signOut() },
    ]);
  }

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton icon="chevron-back" onPress={() => navigation.goBack()} />
        <Text variant="title">Settings</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Appearance */}
      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        Appearance
      </Text>
      <Card padding={16} style={styles.card}>
        <Text variant="bodyStrong" style={styles.cardTitle}>
          Theme
        </Text>
        <SegmentedControl<ThemeMode>
          value={settings.themeMode}
          onChange={(mode) => settings.set({ themeMode: mode })}
          segments={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
      </Card>

      {/* Preferences */}
      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        Preferences
      </Text>
      <Card padding={4} style={styles.card}>
        <ToggleRow
          icon="phone-portrait-outline"
          title="Haptic feedback"
          subtitle="Subtle taps as you interact"
          value={settings.hapticsEnabled}
          onValueChange={(v) => settings.set({ hapticsEnabled: v })}
        />
        <Divider />
        <Pressable style={styles.toggleRow} onPress={() => navigation.navigate('NotificationSettings')}>
          <View style={[styles.toggleIcon, { backgroundColor: theme.colors.backgroundDim }]}>
            <Ionicons name="notifications-outline" size={18} color={theme.colors.textSecondary} />
          </View>
          <View style={styles.toggleText}>
            <Text variant="bodyStrong">Reminders</Text>
            <Text variant="caption" color="textMuted">
              {settings.reminders.enabled ? 'On · tasks, habits, routines & more' : 'Off'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </Pressable>
      </Card>

      {/* About */}
      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        About
      </Text>
      <Card padding={16} style={styles.card}>
        <View style={styles.aboutRow}>
          <View style={[styles.mark, { borderColor: theme.colors.accent }]}>
            <View style={[styles.dot, { backgroundColor: theme.colors.accent }]} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{config.app.name}</Text>
            <Text variant="caption" color="textMuted">
              {config.app.tagline}
            </Text>
          </View>
          <Text variant="caption" color="textFaint">
            v1.0.0
          </Text>
        </View>
      </Card>

      <Button
        label="Sign out"
        variant="danger"
        icon="log-out-outline"
        onPress={confirmSignOut}
        style={styles.signOut}
      />
    </Screen>
  );
}

function ToggleRow({
  icon,
  title,
  subtitle,
  value,
  onValueChange,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.toggleRow}>
      <View style={[styles.toggleIcon, { backgroundColor: theme.colors.backgroundDim }]}>
        <Ionicons name={icon} size={18} color={theme.colors.textSecondary} />
      </View>
      <View style={styles.toggleText}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="caption" color="textMuted">
          {subtitle}
        </Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ true: theme.colors.accent, false: theme.colors.border }}
        thumbColor={theme.colors.surface}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    marginBottom: 16,
  },
  sectionLabel: { marginTop: 20, marginBottom: 10, marginLeft: 4 },
  card: { gap: 12 },
  cardTitle: {},
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  toggleIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleText: { flex: 1, gap: 2 },
  aboutRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  mark: {
    width: 40,
    height: 40,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 14, height: 14, borderRadius: 7 },
  signOut: { marginTop: 28 },
});
