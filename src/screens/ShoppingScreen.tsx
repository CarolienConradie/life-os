import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { Divider } from '@/components/Divider';
import { EmptyState } from '@/components/EmptyState';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { Screen } from '@/components/Screen';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { ShoppingComposer } from '@/features/shopping/ShoppingComposer';
import { useCompletionFeedback } from '@/hooks/useCompletionFeedback';
import { useTheme } from '@/hooks/useTheme';
import {
  selectActiveLists,
  selectPurchased,
  selectSectionsInActiveList,
  selectUnpurchased,
  useShoppingStore,
} from '@/store/shoppingStore';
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
  const lists = useShoppingStore(selectActiveLists);
  const activeListId = useShoppingStore((s) => s.activeListId);
  const setActiveList = useShoppingStore((s) => s.setActiveList);
  const createList = useShoppingStore((s) => s.createList);
  const renameList = useShoppingStore((s) => s.renameList);
  const deleteList = useShoppingStore((s) => s.deleteList);
  const unpurchased = useShoppingStore(selectUnpurchased);
  const purchased = useShoppingStore(selectPurchased);
  const sections = useShoppingStore(selectSectionsInActiveList);
  const togglePurchased = useShoppingStore((s) => s.togglePurchased);
  const removeItem = useShoppingStore((s) => s.remove);
  const clearPurchased = useShoppingStore((s) => s.clearPurchased);
  const { fire: fireFeedback } = useCompletionFeedback();

  const [composerOpen, setComposerOpen] = useState(false);
  const [editItem, setEditItem] = useState<ShoppingItem | null>(null);
  const [newListSheetOpen, setNewListSheetOpen] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [renameSheetOpen, setRenameSheetOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');

  // When the current list has any sections defined, we group by section.
  // Otherwise we fall back to the classic category grouping.
  const useSections = sections.length > 0;

  const groupedByCategory = useMemo(() => {
    const map: Record<string, ShoppingItem[]> = {};
    for (const it of unpurchased) {
      (map[it.category] ??= []).push(it);
    }
    return CATEGORY_ORDER.filter((c) => map[c]?.length).map((c) => ({
      title: CATEGORY_LABELS[c],
      icon: CATEGORY_ICONS[c],
      key: c,
      items: map[c]!,
    }));
  }, [unpurchased]);

  const groupedBySection = useMemo(() => {
    const map: Record<string, ShoppingItem[]> = {};
    for (const it of unpurchased) {
      const key = it.section?.trim() || 'Uncategorised';
      (map[key] ??= []).push(it);
    }
    // Preserve the sorted section order from the store, then append "Uncategorised" last.
    const order = [...sections, ...(map['Uncategorised'] ? ['Uncategorised'] : [])];
    return order
      .filter((s) => map[s]?.length)
      .map((s) => ({
        title: s,
        icon: 'bookmark-outline' as keyof typeof Ionicons.glyphMap,
        key: s,
        items: map[s]!,
      }));
  }, [unpurchased, sections]);

  const groups = useSections ? groupedBySection : groupedByCategory;

  const activeList = lists.find((l) => l.id === activeListId);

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

  function handleCreateList() {
    if (!newListName.trim()) return;
    createList(newListName);
    setNewListName('');
    setNewListSheetOpen(false);
  }

  function handleRenameList() {
    if (!renameValue.trim() || !activeListId) return;
    renameList(activeListId, renameValue);
    setRenameSheetOpen(false);
  }

  function confirmDeleteList() {
    if (!activeListId || lists.length <= 1) return;
    const name = activeList?.name ?? 'this list';
    const doDelete = () => deleteList(activeListId);
    if (Platform.OS === 'web') {
      if (window.confirm(`Delete "${name}" and all its items?`)) doDelete();
      return;
    }
    Alert.alert('Delete list', `Delete "${name}" and all its items?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: doDelete },
    ]);
  }

  return (
    <Screen scroll>
      <View style={styles.header}>
        {navigation.canGoBack() && (
          <IconButton
            icon="chevron-back"
            onPress={() => navigation.goBack()}
            accessibilityLabel="Go back"
          />
        )}
        <View style={styles.titles}>
          <Text variant="title">Shopping</Text>
          <Text variant="caption" color="textMuted">
            {unpurchased.length ? `${unpurchased.length} to buy` : 'Nothing on the list'}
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

      {/* List selector */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.listSelector}
      >
        {lists.map((list) => (
          <Chip
            key={list.id}
            label={list.name}
            selected={list.id === activeListId}
            onPress={() => setActiveList(list.id)}
          />
        ))}
        <Chip
          label="+ New list"
          icon="add-outline"
          onPress={() => {
            setNewListName('');
            setNewListSheetOpen(true);
          }}
        />
      </ScrollView>

      {/* List actions */}
      {activeList && (
        <View style={styles.listActions}>
          <Pressable
            onPress={() => {
              setRenameValue(activeList.name);
              setRenameSheetOpen(true);
            }}
            hitSlop={8}
          >
            <Text variant="caption" color="textMuted">
              Rename
            </Text>
          </Pressable>
          {lists.length > 1 && (
            <Pressable onPress={confirmDeleteList} hitSlop={8}>
              <Text variant="caption" color="danger">
                Delete list
              </Text>
            </Pressable>
          )}
        </View>
      )}

      {unpurchased.length === 0 && purchased.length === 0 ? (
        <EmptyState
          icon="basket-outline"
          title="Empty basket"
          message="Start a list to keep the essentials in one place."
          actionLabel="Add first item"
          onAction={openAdd}
        />
      ) : (
        <>
          {groups.map(({ title, icon, key, items: groupItems }) => (
            <View key={key} style={styles.section}>
              <View style={styles.sectionHeader}>
                <Ionicons name={icon} size={16} color={theme.colors.textMuted} />
                <Text variant="label" color="textMuted">
                  {title} · {groupItems.length}
                </Text>
              </View>
              <Card padding={0}>
                {groupItems.map((it, i) => (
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
                        {(it.quantity || it.notes || (useSections && it.category)) && (
                          <Text variant="caption" color="textMuted" numberOfLines={1}>
                            {[
                              it.quantity,
                              useSections ? CATEGORY_LABELS[it.category] : null,
                              it.notes,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </Text>
                        )}
                      </Pressable>
                      <Pressable
                        onPress={() => removeItem(it.id)}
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
                <Pressable onPress={() => clearPurchased()} hitSlop={8}>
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
                          {
                            backgroundColor: theme.colors.accent,
                            borderColor: theme.colors.accent,
                          },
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

      {/* New list sheet */}
      <SheetOrModal
        visible={newListSheetOpen}
        onClose={() => setNewListSheetOpen(false)}
        title="New list"
        footer={<Button label="Create" onPress={handleCreateList} disabled={!newListName.trim()} />}
      >
        <View style={styles.sheetBody}>
          <Input
            value={newListName}
            onChangeText={setNewListName}
            placeholder="e.g. Woolworths, Home essentials"
            autoFocus
          />
        </View>
      </SheetOrModal>

      {/* Rename list sheet */}
      <SheetOrModal
        visible={renameSheetOpen}
        onClose={() => setRenameSheetOpen(false)}
        title="Rename list"
        footer={<Button label="Save" onPress={handleRenameList} disabled={!renameValue.trim()} />}
      >
        <View style={styles.sheetBody}>
          <Input
            value={renameValue}
            onChangeText={setRenameValue}
            placeholder="List name"
            autoFocus
          />
        </View>
      </SheetOrModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.sm,
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  titles: { flex: 1 },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listSelector: { gap: spacing.sm, paddingBottom: spacing.sm, marginBottom: spacing.xs },
  listActions: {
    flexDirection: 'row',
    gap: spacing.lg,
    marginBottom: spacing.lg,
    marginLeft: spacing.xs,
  },
  section: { marginBottom: spacing.xl },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing['xs+'],
    marginBottom: spacing.sm,
    marginLeft: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing['md+'],
    paddingVertical: spacing.md,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: radius.full,
    borderWidth: 1.5,
  },
  checkboxChecked: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, gap: spacing['2xs'] },
  strike: { textDecorationLine: 'line-through' },
  sheetBody: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg },
});
