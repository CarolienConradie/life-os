import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AddCategorySheet } from '@/components/AddCategorySheet';
import { Pressable } from '@/components/Pressable';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { HABIT_CATEGORIES } from '@/constants/habits';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useSettingsStore } from '@/store/settingsStore';
import type { Habit } from '@/types';

type Option = { id: string; label: string; icon: string; color?: string };

/**
 * Which habits the list shows, as one button that opens a list, not a row
 * of chips.
 *
 * The chip row showed four categories at phone width and scrolled the rest
 * out of sight, and every custom category made it longer. One button says
 * what is showing ("Health · 3"), the list says what each category holds, and
 * the last row adds a category: the way to "more" was only in the composer.
 */
export function HabitCategoryFilter({
  habits,
  value,
  onChange,
}: {
  /** The active habits, for the counts. */
  habits: Habit[];
  value: string;
  onChange: (id: string) => void;
}) {
  const theme = useTheme();
  const customCats = useSettingsStore((s) => s.customHabitCategories);
  const addCategory = useSettingsStore((s) => s.addHabitCategory);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);

  const options: Option[] = [
    { id: 'all', label: 'All habits', icon: 'apps-outline' },
    ...HABIT_CATEGORIES.map((c) => ({ id: c.id, label: c.label, icon: c.icon, color: c.color })),
    ...customCats.map((c) => ({ id: c.id, label: c.label, icon: c.icon, color: c.color })),
  ];
  const count = (id: string) =>
    id === 'all' ? habits.length : habits.filter((h) => h.category === id).length;
  const current = options.find((o) => o.id === value) ?? options[0]!;

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Showing ${current.label}, ${habitsWord(count(current.id))}. Change category`}
        style={[
          styles.button,
          { borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
        ]}
      >
        <Ionicons
          name={current.icon as keyof typeof Ionicons.glyphMap}
          size={16}
          color={current.color ?? theme.colors.textMuted}
        />
        <Text variant="bodyStrong" numberOfLines={1} style={styles.buttonLabel}>
          {current.label}
        </Text>
        <Text variant="caption" color="textMuted">
          {count(current.id)}
        </Text>
        <Ionicons name="chevron-down" size={16} color={theme.colors.textMuted} />
      </Pressable>

      <SheetOrModal visible={open} onClose={() => setOpen(false)} title="Show habits in" scroll>
        <View style={styles.list}>
          {options.map((o) => {
            const selected = o.id === value;
            const n = count(o.id);
            return (
              <Pressable
                key={o.id}
                onPress={() => {
                  onChange(o.id);
                  setOpen(false);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                aria-pressed={selected}
                accessibilityLabel={`${o.label}, ${habitsWord(n)}`}
                style={[styles.row, selected && { backgroundColor: theme.colors.backgroundDim }]}
              >
                <Ionicons
                  name={o.icon as keyof typeof Ionicons.glyphMap}
                  size={18}
                  color={o.color ?? theme.colors.textMuted}
                />
                <Text
                  variant="body"
                  color={n === 0 && !selected ? 'textMuted' : 'text'}
                  style={styles.rowLabel}
                >
                  {o.label}
                </Text>
                <Text variant="caption" color="textMuted">
                  {n}
                </Text>
                {selected && <Ionicons name="checkmark" size={18} color={theme.colors.accent} />}
              </Pressable>
            );
          })}
          <Pressable
            onPress={() => {
              setOpen(false);
              setAdding(true);
            }}
            accessibilityRole="button"
            style={styles.row}
          >
            <Ionicons name="add" size={18} color={theme.colors.accentDeep} />
            <Text variant="body" style={[styles.rowLabel, { color: theme.colors.accentDeep }]}>
              New category…
            </Text>
          </Pressable>
        </View>
      </SheetOrModal>

      <AddCategorySheet
        visible={adding}
        onClose={() => setAdding(false)}
        onAdd={(cat) => {
          addCategory(cat);
          setAdding(false);
        }}
      />
    </>
  );
}

function habitsWord(n: number): string {
  return n === 1 ? '1 habit' : `${n} habits`;
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    minHeight: 40,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  buttonLabel: { flexShrink: 1 },
  // Sheets pad their own content, as the skip sheet does.
  list: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing['2xs'] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  rowLabel: { flex: 1 },
});
