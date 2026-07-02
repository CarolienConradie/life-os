import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { IconButton } from '@/components/IconButton';
import { Divider } from '@/components/Divider';
import { useTheme } from '@/hooks/useTheme';
import { useShoppingStore } from '@/store/shoppingStore';
import { useCompletionFeedback } from '@/hooks/useCompletionFeedback';
import { ShoppingComposer } from '@/features/shopping/ShoppingComposer';
import type { ShoppingCategory, ShoppingItem } from '@/types';

const CATEGORY_ORDER: ShoppingCategory[] = [
  'produce',
  'dairy',
  'meat',
  'pantry',
  'frozen',
  'household',
  'personal',
  'other',
];

const CATEGORY_LABELS: Record<ShoppingCategory, string> = {
  produce: 'Produce',
  dairy: 'Dairy',
  meat: 'Meat & fish',
  pantry: 'Pantry',
  frozen: 'Frozen',
  household: 'Household',
  personal: 'Personal',
  other: 'Other',
};

const CATEGORY_ICONS: Record<ShoppingCategory, keyof typeof Ionicons.glyphMap> = {
  produce: 'leaf-outline',
  dairy: 'cafe-outline',
  meat: 'restaurant-outline',
  pantry: 'file-tray-outline',
  frozen: 'snow-outline',
  household: 'home-outline',
  personal: 'person-outline',
  other: 'ellipsis-horizontal',
};

export function ShoppingScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const items = useShoppingStore((s) => s.items);
  const togglePurchased = useShoppingStore((s) => s.togglePurchased);
  const remove = useShoppingStore((s) => s.remove);
  const clearPurchased = useShoppingStore((s) => s.clearPurchased);
  const { fire: fireFeedback } = useCompletionFeedback();

  const [composerOpen, setComposerOpen] = useState(false);
  const [editItem, setEditItem] = useState<ShoppingItem | null>(null);

  const grouped = useMemo(() => {
    const unpurchased = items.filter((i) => !i.purchased);
    const map: Record<string, ShoppingItem[]> = {};
    for (const it of unpurchased) {
      (map[it.category] ??= []).push(it);
    }
    return CATEGORY_ORDER.filter((c) => map[c]?.length).map((c) => ({
      category: c,
      items: map[c]!,
    }));
  }, [items]);

  const purchased = useMemo(() => items.filter((i) => i.purchased), [items]);

  function openAdd() {
    setEditItem(null);
    setComposerOpen(true);
  }

  function openEdit(item: ShoppingItem) {
    setEditItem(item);
    setComposerOpen(true);
  }

  function handleToggle(item: ShoppingItem) {
    togglePurchased(item.id);
    if (!item.purchased) fireFeedback('taskComplete');
  }

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton icon="chevron-back" onPress={() => navigation.goBack()} />
        <View style={styles.titles}>
          <Text variant="title">Shopping</Text>
          <Text variant="caption" color="textMuted">
            {items.filter((i) => !i.purchased).length
              ? `${items.filter((i) => !i.purchased).length} to buy`
              : 'Nothing on the list'}
          </Text>
        </View>
        <Pressable
          onPress={openAdd}
          style={[styles.addBtn, { backgroundColor: theme.colors.primary }]}
          accessibilityLabel="Add shopping item"
        >
          <Ionicons name="add" size={22} color={theme.colors.onPrimary} />
        </Pressable>
      </View>

      {items.length === 0 ? (
        <EmptyState
          icon="basket-outline"
          title="Empty basket"
          message="Start a list to keep the essentials in one place. It stays in sync across your day."
          actionLabel="Add first item"
          onAction={openAdd}
        />
      ) : (
        <>
          {grouped.map(({ category, items: catItems }) => (
            <View key={category} style={styles.section}>
              <View style={styles.sectionHeader}>
                <Ionicons
                  name={CATEGORY_ICONS[category]}
                  size={16}
                  color={theme.colors.textMuted}
                />
                <Text variant="label" color="textMuted">
                  {CATEGORY_LABELS[category]} · {catItems.length}
                </Text>
              </View>
              <Card padding={0}>
                {catItems.map((it, i) => (
                  <View key={it.id}>
                    {i > 0 && <Divider />}
                    <View style={styles.row}>
                      <Pressable
                        onPress={() => handleToggle(it)}
                        style={[styles.checkbox, { borderColor: theme.colors.border }]}
                        accessibilityLabel={`Mark ${it.name} as purchased`}
                      />
                      <Pressable style={styles.rowText} onPress={() => openEdit(it)}>
                        <Text variant="bodyStrong" numberOfLines={1}>
                          {it.name}
                        </Text>
                        {(it.quantity || it.notes) && (
                          <Text variant="caption" color="textMuted" numberOfLines={1}>
                            {[it.quantity, it.notes].filter(Boolean).join(' · ')}
                          </Text>
                        )}
                      </Pressable>
                      <Pressable
                        onPress={() => remove(it.id)}
                        hitSlop={8}
                        accessibilityLabel={`Remove ${it.name}`}
                      >
                        <Ionicons name="close" size={18} color={theme.colors.textFaint} />
                      </Pressable>
                    </View>
                  </View>
                ))}
              </Card>
            </View>
          ))}

          {purchased.length > 0 && (
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text variant="label" color="textMuted">
                  In the basket · {purchased.length}
                </Text>
                <Pressable onPress={clearPurchased} hitSlop={8}>
                  <Text variant="caption" color="textMuted">
                    Clear
                  </Text>
                </Pressable>
              </View>
              <Card padding={0}>
                {purchased.map((it, i) => (
                  <View key={it.id}>
                    {i > 0 && <Divider />}
                    <View style={styles.row}>
                      <Pressable
                        onPress={() => handleToggle(it)}
                        style={[
                          styles.checkbox,
                          styles.checkboxChecked,
                          { backgroundColor: theme.colors.accent, borderColor: theme.colors.accent },
                        ]}
                        accessibilityLabel={`Unmark ${it.name}`}
                      >
                        <Ionicons name="checkmark" size={12} color={theme.colors.onPrimary} />
                      </Pressable>
                      <View style={styles.rowText}>
                        <Text
                          variant="body"
                          color="textMuted"
                          style={styles.strike}
                          numberOfLines={1}
                        >
                          {it.name}
                        </Text>
                      </View>
                    </View>
                  </View>
                ))}
              </Card>
            </View>
          )}
        </>
      )}

      <ShoppingComposer
        visible={composerOpen}
        onClose={() => setComposerOpen(false)}
        item={editItem}
      />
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
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: { marginBottom: 20 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 8,
    marginLeft: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
  },
  checkboxChecked: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, gap: 2 },
  strike: { textDecorationLine: 'line-through' },
});
