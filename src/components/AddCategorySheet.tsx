import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/hooks/useTheme';
import type { CustomCategory } from '@/store/settingsStore';
import { createId } from '@/utils/id';

import { Button } from './Button';
import { IconButton } from './IconButton';
import { Input } from './Input';
import { Text } from './Text';

const COLORS = [
  '#7E9B8A', '#6B86A8', '#C29A3B', '#B5836A', '#8A7CA8',
  '#5E9A8E', '#9B6B8A', '#6A8AB5', '#7A8A9B', '#5E7A6A',
];

const ICONS: (keyof typeof Ionicons.glyphMap)[] = [
  'folder-outline', 'star-outline', 'flag-outline', 'bulb-outline',
  'rocket-outline', 'gift-outline', 'paw-outline', 'game-controller-outline',
  'musical-notes-outline', 'camera-outline', 'globe-outline', 'sparkles-outline',
  'cart-outline', 'construct-outline', 'school-outline', 'airplane-outline',
];

interface Props {
  visible: boolean;
  onClose: () => void;
  onAdd: (cat: CustomCategory) => void;
}

export function AddCategorySheet({ visible, onClose, onAdd }: Props) {
  const theme = useTheme();
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<string>(ICONS[0]!);
  const [color, setColor] = useState(COLORS[0]!);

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
      <Pressable style={styles.backdrop} onPress={onClose} />
      <SafeAreaView edges={['bottom']} style={styles.sheetWrap} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: theme.colors.surface }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text variant="heading">New category</Text>
            <IconButton icon="close" tone="soft" size={18} onPress={onClose} />
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Input
              placeholder="Category name"
              value={name}
              onChangeText={setName}
              autoFocus
            />

            <Text variant="label" color="textMuted" style={styles.sectionLabel}>Icon</Text>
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
                    <Ionicons
                      name={ic}
                      size={18}
                      color={active ? color : theme.colors.textMuted}
                    />
                  </Pressable>
                );
              })}
            </View>

            <Text variant="label" color="textMuted" style={styles.sectionLabel}>Colour</Text>
            <View style={styles.colorRow}>
              {COLORS.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setColor(c)}
                  style={[
                    styles.swatch,
                    { backgroundColor: c, borderColor: color === c ? theme.colors.text : 'transparent' },
                  ]}
                />
              ))}
            </View>

            <Button
              label="Add category"
              onPress={handleAdd}
              style={styles.submit}
            />
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(20,18,15,0.35)' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '85%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 24,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#0000001A',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  sectionLabel: { marginTop: 16, marginBottom: 8, marginLeft: 2 },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  iconTile: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  swatch: { width: 30, height: 30, borderRadius: 15, borderWidth: 2 },
  submit: { marginTop: 20 },
});
