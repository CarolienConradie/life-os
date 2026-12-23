import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { colorName, HABIT_COLORS } from '@/constants/prompts';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { CustomCategory } from '@/store/settingsStore';
import { createId } from '@/utils/id';

import { Button } from './Button';
import { Input } from './Input';
import { SheetOrModal } from './SheetOrModal';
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

  // The shared sheet: a tray on a phone, a card in the middle on a desktop. It
  // was its own bottom tray, stretched across the whole window there.
  return (
    <SheetOrModal
      visible={visible}
      onClose={onClose}
      title={`New ${noun}`}
      footer={<Button label={`Add ${noun}`} onPress={handleAdd} />}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.body}
      >
        <Input
          label="Name"
          placeholder={noun === 'list' ? 'List name' : 'Category name'}
          value={name}
          onChangeText={setName}
          autoFocus
        />

        <Text variant="label" color="textMuted" style={styles.sectionLabel}>
          Icon
        </Text>
        <View style={styles.iconGrid} accessibilityRole="radiogroup" accessibilityLabel="Icon">
          {ICONS.map((ic) => {
            const active = icon === ic;
            return (
              <Pressable
                accessibilityRole="radio"
                key={ic}
                onPress={() => setIcon(ic)}
                accessibilityLabel={`Icon: ${ic.replace(/-outline$/, '').replace(/-/g, ' ')}`}
                accessibilityState={{ checked: active }}
                aria-checked={active}
                style={[
                  styles.iconTile,
                  {
                    backgroundColor: active ? color + '22' : theme.colors.backgroundDim,
                    borderColor: active ? color : 'transparent',
                  },
                ]}
              >
                <Ionicons
                  name={ic}
                  size={18}
                  color={active ? theme.colors.text : theme.colors.textMuted}
                />
              </Pressable>
            );
          })}
        </View>

        <Text variant="label" color="textMuted" style={styles.sectionLabel}>
          Colour
        </Text>
        <View style={styles.colorRow} accessibilityRole="radiogroup" accessibilityLabel="Colour">
          {COLORS.map((c) => (
            <Pressable
              key={c}
              onPress={() => setColor(c)}
              accessibilityRole="radio"
              accessibilityLabel={`Colour: ${colorName(c)}`}
              accessibilityState={{ checked: color === c }}
              aria-checked={color === c}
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
      </ScrollView>
    </SheetOrModal>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl },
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
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  swatch: { width: 32, height: 32, borderRadius: radius.full, borderWidth: 2 },
});
