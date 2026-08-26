import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, View, ViewStyle } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Divider } from '@/components/Divider';
import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { type DashboardSectionId, useSettingsStore } from '@/store/settingsStore';

interface SectionMeta {
  id: DashboardSectionId;
  label: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  locked?: boolean;
}

const SECTION_META: SectionMeta[] = [
  {
    id: 'suggestions',
    label: 'Suggestions',
    description: 'Review nudges and setup prompts',
    icon: 'notifications-outline',
  },
  {
    id: 'hero',
    label: 'Today at a glance',
    description: 'Progress ring & quick stats',
    icon: 'speedometer-outline',
    locked: true,
  },
  {
    id: 'morning',
    label: 'Morning ritual',
    description: 'Gratitude, affirmation, intention',
    icon: 'partly-sunny-outline',
  },
  {
    id: 'checkin',
    label: 'Wellness check-in',
    description: 'Mood and energy quick log',
    icon: 'heart-circle-outline',
  },
  {
    id: 'evening',
    label: 'Evening reflection',
    description: 'Close your day mindfully',
    icon: 'moon-outline',
  },
  {
    id: 'routine',
    label: 'Right now (routine)',
    description: 'Active routine for this time of day',
    icon: 'time-outline',
  },
  {
    id: 'tasks',
    label: 'Due today',
    description: "Today's tasks",
    icon: 'checkmark-circle-outline',
  },
  { id: 'cycle', label: 'Cycle', description: 'Phase, day, next period', icon: 'leaf-outline' },
  {
    id: 'habits',
    label: 'Habit rhythm',
    description: 'Daily habit progress',
    icon: 'repeat-outline',
  },
  { id: 'goals', label: 'Goals', description: 'The bigger picture', icon: 'flag-outline' },
];

export function CustomizeDashboardScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const isWeb = Platform.OS === 'web';

  const sections = useSettingsStore((s) => s.dashboardSections);
  const toggle = useSettingsStore((s) => s.toggleDashboardSection);
  const reorder = useSettingsStore((s) => s.reorderDashboardSection);
  const move = useSettingsStore((s) => s.moveDashboardSection);
  const reset = useSettingsStore((s) => s.resetDashboard);

  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [draggingId, setDraggingId] = useState<DashboardSectionId | null>(null);

  const ordered = [...sections].sort((a, b) => a.order - b.order);

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          onPress={() => navigation.goBack()}
          accessibilityLabel="Go back"
        />
        <View style={styles.headerTitles}>
          <Text variant="title">Customize</Text>
          <Text variant="caption" color="textMuted">
            Reorder & hide dashboard sections
          </Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      <Card padding={4} style={styles.list}>
        {ordered.map((section, i) => {
          const meta = SECTION_META.find((m) => m.id === section.id);
          if (!meta) return null;
          const isFirst = i === 0;
          const isLast = i === ordered.length - 1;
          const isDragging = draggingId === section.id;
          const isDropTarget = dragOverIndex === i && draggingId !== null && !isDragging;

          const rowInner = (
            <>
              {isWeb && (
                <View style={styles.dragHandle} accessibilityLabel="Drag to reorder">
                  <Ionicons name="reorder-two-outline" size={18} color={theme.colors.textMuted} />
                </View>
              )}
              <View style={[styles.iconBox, { backgroundColor: theme.colors.accentSoft }]}>
                <Ionicons name={meta.icon} size={18} color={theme.colors.accentDeep} />
              </View>
              <View style={styles.rowBody}>
                <Text variant="bodyStrong">{meta.label}</Text>
                <Text variant="caption" color="textMuted" numberOfLines={1}>
                  {meta.description}
                </Text>
              </View>

              {/* Reorder controls */}
              <View style={styles.reorder}>
                <IconButton
                  icon="chevron-up"
                  size={16}
                  tone="soft"
                  onPress={() => reorder(section.id, 'up')}
                  accessibilityLabel="Move up"
                  disabled={isFirst}
                />
                <IconButton
                  icon="chevron-down"
                  size={16}
                  tone="soft"
                  onPress={() => reorder(section.id, 'down')}
                  accessibilityLabel="Move down"
                  disabled={isLast}
                />
              </View>

              {/* Visibility toggle */}
              <Pressable
                onPress={() => !meta.locked && toggle(section.id)}
                style={({ pressed }) => [
                  styles.toggle,
                  {
                    backgroundColor: section.enabled
                      ? theme.colors.accent
                      : theme.colors.surfaceMuted,
                    borderColor: section.enabled ? theme.colors.accent : theme.colors.border,
                    opacity: meta.locked ? 0.4 : pressed ? 0.7 : 1,
                  },
                ]}
                accessibilityLabel={section.enabled ? 'Hide section' : 'Show section'}
                disabled={meta.locked}
              >
                <View
                  style={[
                    styles.toggleKnob,
                    {
                      backgroundColor: theme.colors.surface,
                      transform: [{ translateX: section.enabled ? 18 : 2 }],
                    },
                  ]}
                />
              </Pressable>
            </>
          );

          const rowStyle = [
            styles.row,
            isDragging && { opacity: 0.4 },
            isDropTarget && { backgroundColor: theme.colors.accentSoft },
          ] as unknown as ViewStyle;

          const rowNode = isWeb ? (
            React.createElement(
              'div',
              {
                draggable: true,
                onDragStart: (e: React.DragEvent) => {
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', section.id);
                  setDraggingId(section.id);
                },
                onDragEnd: () => {
                  setDraggingId(null);
                  setDragOverIndex(null);
                },
                onDragOver: (e: React.DragEvent) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setDragOverIndex(i);
                },
                onDragLeave: () => {
                  setDragOverIndex((cur) => (cur === i ? null : cur));
                },
                onDrop: (e: React.DragEvent) => {
                  e.preventDefault();
                  const draggedId = e.dataTransfer.getData('text/plain') as DashboardSectionId;
                  if (draggedId && draggedId !== section.id) {
                    move(draggedId, i);
                  }
                  setDraggingId(null);
                  setDragOverIndex(null);
                },
                style: {
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.md,
                  paddingLeft: spacing.sm,
                  paddingRight: spacing.sm,
                  paddingTop: spacing.md,
                  paddingBottom: spacing.md,
                  cursor: 'grab',
                  opacity: isDragging ? 0.4 : 1,
                  backgroundColor: isDropTarget ? theme.colors.accentSoft : 'transparent',
                  borderRadius: radius.sm,
                },
              },
              rowInner,
            )
          ) : (
            <View style={rowStyle}>{rowInner}</View>
          );

          return (
            <View key={section.id}>
              {i > 0 && <Divider />}
              {rowNode}
            </View>
          );
        })}
      </Card>

      <View style={styles.footer}>
        <Button label="Reset to default" variant="ghost" icon="refresh-outline" onPress={reset} />
      </View>

      <View style={styles.hint}>
        <Ionicons name="information-circle-outline" size={14} color={theme.colors.textFaint} />
        <Text variant="caption" color="textFaint" style={{ flex: 1 }}>
          {isWeb ? 'Drag rows to reorder, or use the arrows. ' : ''}Hidden sections stay available —
          turn them back on any time. "Today at a glance" stays visible to keep your bearings.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  headerTitles: { flex: 1, alignItems: 'center', gap: spacing['2xs'] },
  list: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.md,
    ...(Platform.OS === 'web' ? ({ cursor: 'grab' } as unknown as ViewStyle) : {}),
  },
  dragHandle: {
    width: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1, gap: spacing['2xs'] },
  reorder: { gap: spacing['2xs'] },
  toggle: {
    width: 40,
    height: 24,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  toggleKnob: {
    width: 20,
    height: 20,
    borderRadius: radius.full,
  },
  footer: { marginTop: spacing.lg, alignItems: 'center' },
  hint: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing['xs+'],
    marginTop: spacing['2xl'],
    paddingHorizontal: spacing.xs,
  },
});
