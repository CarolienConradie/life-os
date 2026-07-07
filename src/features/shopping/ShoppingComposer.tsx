import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Text } from '@/components/Text';
import { Input } from '@/components/Input';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { SheetOrModal } from '@/components/SheetOrModal';
import { useShoppingStore, selectSectionsInActiveList } from '@/store/shoppingStore';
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
  const add = useShoppingStore((s) => s.add);
  const update = useShoppingStore((s) => s.update);
  const editing = !!item;

  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [category, setCategory] = useState<ShoppingCategory>('produce');
  const [section, setSection] = useState('');
  const [notes, setNotes] = useState('');
  const knownSections = useShoppingStore(selectSectionsInActiveList);

  useEffect(() => {
    if (!visible) return;
    setName(item?.name ?? '');
    setQuantity(item?.quantity ?? '');
    setCategory(item?.category ?? 'produce');
    setSection(item?.section ?? '');
    setNotes(item?.notes ?? '');
  }, [visible, item]);

  function save() {
    if (!name.trim()) return;
    if (editing && item) {
      update(item.id, {
        name: name.trim(),
        quantity: quantity.trim() || undefined,
        category,
        section: section.trim() || undefined,
        notes: notes.trim() || undefined,
      });
    } else {
      add({ name, quantity, category, section, notes });
    }
    onClose();
  }

  return (
    <SheetOrModal
      visible={visible}
      onClose={onClose}
      title={editing ? 'Edit item' : 'Add to list'}
      footer={
        <Button label={editing ? 'Save' : 'Add item'} onPress={save} disabled={!name.trim()} />
      }
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" style={{ maxHeight: 460 }}>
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
          label="Section · optional"
          value={section}
          onChangeText={setSection}
          placeholder="e.g. This week, Party, Deep pantry"
        />
        {knownSections.length > 0 && (
          <View style={styles.chipRow}>
            {knownSections.map((s) => (
              <Chip
                key={s}
                label={s}
                selected={section === s}
                onPress={() => setSection(s)}
              />
            ))}
            {section.length > 0 && !knownSections.includes(section) && (
              <Chip
                label={`New: ${section}`}
                selected
                onPress={() => {}}
                icon="add-outline"
              />
            )}
          </View>
        )}

        <Input
          label="Notes"
          value={notes}
          onChangeText={setNotes}
          placeholder="Optional"
          multiline
        />
      </ScrollView>
    </SheetOrModal>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 16, gap: 12 },
  sectionLabel: { marginTop: 12, marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
