import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { type AppModule, useSettingsStore } from '@/store/settingsStore';

type Nav = NativeStackNavigationProp<AppStackParamList>;

interface MoreLink {
  key: keyof AppStackParamList | 'settings';
  label: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  module?: AppModule;
}

const LIFE_LINKS: MoreLink[] = [
  {
    key: 'Goals',
    label: 'Goals',
    description: 'The bigger picture',
    icon: 'flag-outline',
    module: 'goals',
  },
  {
    key: 'Values',
    label: 'Values & vision',
    description: 'The foundation everything ladders up to',
    icon: 'heart-outline',
  },
  {
    key: 'Cycle',
    label: 'Cycle',
    description: 'Phase, day, next period',
    icon: 'leaf-outline',
    module: 'cycle',
  },
  {
    key: 'Shopping',
    label: 'Shopping',
    description: 'Keep the essentials in one place',
    icon: 'basket-outline',
    module: 'shopping',
  },
  {
    key: 'Medication',
    label: 'Medication',
    description: 'Track schedules and log doses',
    icon: 'medical-outline',
    module: 'medication',
  },
];

const REVIEW_LINKS: MoreLink[] = [
  {
    key: 'WeeklyReview',
    label: 'Weekly review',
    description: 'Patterns, mindset consistency, insights',
    icon: 'stats-chart-outline',
  },
  {
    key: 'AlignmentMap',
    label: 'Alignment map',
    description: 'How values, goals and daily work connect',
    icon: 'git-network-outline',
  },
];

const ACCOUNT_LINKS: MoreLink[] = [
  {
    key: 'Profile',
    label: 'Profile',
    description: 'Focus areas, priorities, analytics',
    icon: 'person-outline',
  },
  {
    key: 'Settings',
    label: 'Settings',
    description: 'Appearance, feedback, modules',
    icon: 'settings-outline',
  },
];

export function MoreScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const enabledModules = useSettingsStore((s) => s.enabledModules);

  function renderLinks(links: MoreLink[]) {
    return links
      .filter((l) => !l.module || enabledModules.includes(l.module))
      .map((link) => (
        <Card
          key={link.key}
          onPress={() => navigation.navigate(link.key as any)}
          padding={16}
          style={styles.linkCard}
        >
          <View style={[styles.iconBox, { backgroundColor: theme.colors.accentSoft }]}>
            <Ionicons name={link.icon} size={18} color={theme.colors.accentDeep} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{link.label}</Text>
            <Text variant="caption" color="textMuted" numberOfLines={1}>
              {link.description}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </Card>
      ));
  }

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton icon="chevron-back" onPress={() => navigation.goBack()} />
        <View style={styles.titles}>
          <Text variant="title">More</Text>
          <Text variant="caption" color="textMuted">
            All the pieces of LifeOS
          </Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        Life
      </Text>
      <View style={styles.list}>{renderLinks(LIFE_LINKS)}</View>

      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        Reflect
      </Text>
      <View style={styles.list}>{renderLinks(REVIEW_LINKS)}</View>

      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        Account
      </Text>
      <View style={styles.list}>{renderLinks(ACCOUNT_LINKS)}</View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 8,
    marginBottom: 16,
    gap: 8,
  },
  titles: { flex: 1 },
  sectionLabel: {
    marginTop: 12,
    marginBottom: 8,
    marginLeft: 4,
  },
  list: { gap: 10 },
  linkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
