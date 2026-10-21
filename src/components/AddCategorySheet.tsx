import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HABIT_COLORS } from '@/constants/prompts';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { CustomCategory } from '@/store/settingsStore';
import { createId } from '@/utils/id';

import { Button } from './Button';
import { IconButton } from './IconButton';
import { Input } from './Input';
import { Text } from './Text';

// Custom categories pick from the same palette as habits.
const COLORS = HABIT_COLORS;

const ICONS: (keyof typeof Ionicons.glyphMap)[] = [
  'folder-outline',
  'star-outline',
  'flag-outline',
  'bulb-outline',
  'rocket-outline',
  'gift-outline',
  'paw-outline',
  'game-controller-outline',
  'musical-notes-outline',
  'camera-outline',
  'globe-outline',
  'sparkles-outline',
  'cart-outline',
  'construct-outline',
  'school-outline',
  'airplane-outline',
];

interface Props {
  visible: boolean;
  onClose: () => void;
  onAdd: (cat: CustomCategory) => void;
  /** What it's called where it's added: tasks have lists (item 12). */
  noun?: 'category' | 'list';
}

export function AddCategorySheet({ visible, onClose, onAdd, noun = 'category' }: Props) {
  const theme = useTheme();
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<string>(ICONS[0]!);
  const [color, setColor] = useState<string>(COLORS[0]!);

  function handleAdd() {
    const trimmed = name.trim();
    if (!trimmed) return;
    onAdd({
      id: createId('cat'),
      label: trimmed,
      icon,
      color,
    });
    setName('');
    setIcon(ICONS[0]!);
    setColor(COLORS[0]!);
    onClose();
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        onPress={onClose}
      />
      <SafeAreaView edges={['bottom']} style={styles.sheetWrap} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: theme.colors.surface }]}>
          <View style={[styles.handle, { backgroundColor: theme.colors.border }]} />
          <View style={styles.header}>
            <Text variant="heading">New {noun}</Text>
            <IconButton
              icon="close"
              tone="soft"
              size={18}
              onPress={onClose}
              accessibilityLabel="Close"
            />
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Input
              placeholder={noun === 'list' ? 'List name' : 'Category name'}
              value={name}
              onChangeText={setName}
              autoFocus
            />

            <Text variant="label" color="textMuted" style={styles.sectionLabel}>
              Icon
            </Text>
            <View style={styles.iconGrid}>
              {ICONS.map((ic) => {
                const active = icon === ic;
                return (
                  <Pressable
                    key={ic}
                    onPress={() => setIcon(ic)}
                    style={[
                      styles.iconTile,
                      {
                        backgroundColor: active ? color + '22' : theme.colors.backgroundDim,
                        borderColor: active ? color : 'transparent',
                      },
                    ]}
                  >
                    <Ionicons name={ic} size={18} color={active ? color : theme.colors.textMuted} />
                  </Pressable>
                );
              })}
            </View>

            <Text variant="label" color="textMuted" style={styles.sectionLabel}>
              Colour
            </Text>
            <View style={styles.colorRow}>
              {COLORS.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setColor(c)}
                  style={[
                    styles.swatch,
                    {
                      backgroundColor: c,
                      borderColor: color === c ? theme.colors.text : 'transparent',
                    },
                  ]}
                />
              ))}
            </View>

            <Button label={`Add ${noun}`} onPress={handleAdd} style={styles.submit} />
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '85%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing['sm+'],
    paddingBottom: spacing['2xl'],
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.full,
    // colour applied inline from the theme (see the handle View)
    marginBottom: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  sectionLabel: { marginTop: spacing.lg, marginBottom: spacing.sm, marginLeft: spacing['2xs'] },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  iconTile: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing['sm+'] },
  swatch: { width: 30, height: 30, borderRadius: radius.full, borderWidth: 2 },
  submit: { marginTop: spacing.xl },
});
