import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { Text } from '@/components/Text';
import { Input } from '@/components/Input';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { IconButton } from '@/components/IconButton';
import { useTheme } from '@/hooks/useTheme';
import { useShoppingStore } from '@/store/shoppingStore';
import type { ShoppingCategory, ShoppingItem } from '@/types';

interface ShoppingComposerProps {
  visible: boolean;
  onClose: () => void;
  item?: ShoppingItem | null;
}

const CATEGORIES: { id: ShoppingCategory; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'produce', label: 'Produce', icon: 'leaf-outline' },
  { id: 'dairy', label: 'Dairy', icon: 'cafe-outline' },
  { id: 'meat', label: 'Meat & fish', icon: 'restaurant-outline' },
  { id: 'pantry', label: 'Pantry', icon: 'file-tray-outline' },
  { id: 'frozen', label: 'Frozen', icon: 'snow-outline' },
  { id: 'household', label: 'Household', icon: 'home-outline' },
  { id: 'personal', label: 'Personal', icon: 'person-outline' },
  { id: 'other', label: 'Other', icon: 'ellipsis-horizontal' },
];

export function ShoppingComposer({ visible, onClose, item }: ShoppingComposerProps) {
  const theme = useTheme();
  const add = useShoppingStore((s) => s.add);
  const update = useShoppingStore((s) => s.update);
  const editing = !!item;

  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [category, setCategory] = useState<ShoppingCategory>('produce');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!visible) return;
    setName(item?.name ?? '');
    setQuantity(item?.quantity ?? '');
    setCategory(item?.category ?? 'produce');
    setNotes(item?.notes ?? '');
  }, [visible, item]);

  function save() {
    if (!name.trim()) return;
    if (editing && item) {
      update(item.id, {
        name: name.trim(),
        quantity: quantity.trim() || undefined,
        category,
        notes: notes.trim() || undefined,
      });
    } else {
      add({ name, quantity, category, notes });
    }
    onClose();
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <SafeAreaView edges={['bottom']} style={styles.sheetWrap} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: theme.colors.surface }]}>
          <View style={[styles.handle, { backgroundColor: theme.colors.border }]} />
          <View style={styles.header}>
            <Text variant="heading">{editing ? 'Edit item' : 'Add to list'}</Text>
            <IconButton icon="close" onPress={onClose} />
          </View>

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Input label="Item" value={name} onChangeText={setName} placeholder="Bananas" autoFocus />
            <Input
              label="Quantity"
              value={quantity}
              onChangeText={setQuantity}
              placeholder="6 · 500g · 2 bunches"
            />

            <Text variant="label" color="textMuted" style={styles.sectionLabel}>
              Category
            </Text>
            <View style={styles.chipRow}>
              {CATEGORIES.map((c) => (
                <Chip
                  key={c.id}
                  label={c.label}
                  icon={c.icon}
                  selected={category === c.id}
                  onPress={() => setCategory(c.id)}
                />
              ))}
            </View>

            <Input
              label="Notes"
              value={notes}
              onChangeText={setNotes}
              placeholder="Optional"
              multiline
            />
          </ScrollView>

          <View style={styles.footer}>
            <Button label={editing ? 'Save' : 'Add item'} onPress={save} disabled={!name.trim()} />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(20,18,15,0.35)' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 8,
  },
  handle: { width: 44, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: 8 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 4,
  },
  content: { paddingHorizontal: 20, paddingBottom: 24, gap: 12 },
  sectionLabel: { marginTop: 12, marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  footer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 },
});
