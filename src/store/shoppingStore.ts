import { create } from 'zustand';

import { cache, StorageKeys } from '@/services/storage';
import type { ShoppingCategory, ShoppingItem, ShoppingList } from '@/types';
import { createId } from '@/utils';

import { useAuthStore } from './authStore';

export interface ShoppingItemInput {
  name: string;
  quantity?: string;
  category: ShoppingCategory;
  section?: string;
  notes?: string;
}

interface ShoppingState {
  lists: ShoppingList[];
  items: ShoppingItem[];
  activeListId: string | null;
  loaded: boolean;
  load: () => Promise<void>;
  createList: (name: string) => string;
  renameList: (id: string, name: string) => void;
  archiveList: (id: string) => void;
  deleteList: (id: string) => void;
  setActiveList: (id: string) => void;
  add: (input: ShoppingItemInput) => void;
  update: (id: string, patch: Partial<Omit<ShoppingItem, 'id' | 'userId' | 'createdAt'>>) => void;
  togglePurchased: (id: string) => void;
  remove: (id: string) => void;
  moveItem: (itemId: string, targetListId: string) => void;
  clearPurchased: (listId?: string) => void;
}

function userId(): string | null {
  return useAuthStore.getState().session?.user.id ?? useAuthStore.getState().profile?.id ?? null;
}

function persistLists(lists: ShoppingList[]) {
  void cache.set(StorageKeys.shoppingLists, lists);
}

function persistItems(items: ShoppingItem[]) {
  void cache.set(StorageKeys.shopping, items);
}

function ensureDefaultList(lists: ShoppingList[]): ShoppingList[] {
  if (lists.length > 0) return lists;
  const now = new Date().toISOString();
  return [
    {
      id: createId('slist'),
      userId: userId() ?? 'local',
      name: 'Shopping list',
      archived: false,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export const useShoppingStore = create<ShoppingState>((set, get) => ({
  lists: [],
  items: [],
  activeListId: null,
  loaded: false,

  async load() {
    const cachedItems = await cache.get<ShoppingItem[]>(StorageKeys.shopping);
    const cachedLists = await cache.get<ShoppingList[]>(StorageKeys.shoppingLists);

    // Migration: old items without listId get assigned to a default list
    const lists = ensureDefaultList(cachedLists ?? []);
    const defaultListId = lists[0]!.id;
    const items = (cachedItems ?? []).map((i) => (i.listId ? i : { ...i, listId: defaultListId }));

    set({
      lists,
      items,
      activeListId: defaultListId,
      loaded: true,
    });
    persistLists(lists);
    persistItems(items);
  },

  createList(name) {
    const now = new Date().toISOString();
    const list: ShoppingList = {
      id: createId('slist'),
      userId: userId() ?? 'local',
      name: name.trim(),
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
    const next = [...get().lists, list];
    set({ lists: next, activeListId: list.id });
    persistLists(next);
    return list.id;
  },

  renameList(id, name) {
    const next = get().lists.map((l) =>
      l.id === id ? { ...l, name: name.trim(), updatedAt: new Date().toISOString() } : l,
    );
    set({ lists: next });
    persistLists(next);
  },

  archiveList(id) {
    const next = get().lists.map((l) =>
      l.id === id ? { ...l, archived: true, updatedAt: new Date().toISOString() } : l,
    );
    const active =
      get().activeListId === id ? (next.find((l) => !l.archived)?.id ?? null) : get().activeListId;
    set({ lists: next, activeListId: active });
    persistLists(next);
  },

  deleteList(id) {
    const nextLists = get().lists.filter((l) => l.id !== id);
    const nextItems = get().items.filter((i) => i.listId !== id);
    const active =
      get().activeListId === id
        ? (nextLists.find((l) => !l.archived)?.id ?? null)
        : get().activeListId;
    set({ lists: nextLists, items: nextItems, activeListId: active });
    persistLists(nextLists);
    persistItems(nextItems);
  },

  setActiveList(id) {
    set({ activeListId: id });
  },

  add(input) {
    const state = get();
    const listId = state.activeListId ?? state.lists[0]?.id;
    if (!listId) return;
    const now = new Date().toISOString();
    const item: ShoppingItem = {
      id: createId('shop'),
      userId: userId() ?? 'local',
      listId,
      name: input.name.trim(),
      quantity: input.quantity?.trim() || undefined,
      category: input.category,
      section: input.section?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      purchased: false,
      createdAt: now,
      updatedAt: now,
    };
    const next = [item, ...state.items];
    set({ items: next });
    persistItems(next);
  },

  update(id, patch) {
    const next = get().items.map((i) =>
      i.id === id ? { ...i, ...patch, updatedAt: new Date().toISOString() } : i,
    );
    set({ items: next });
    persistItems(next);
  },

  togglePurchased(id) {
    const now = new Date().toISOString();
    const next = get().items.map((i) =>
      i.id === id
        ? {
            ...i,
            purchased: !i.purchased,
            purchasedAt: !i.purchased ? now : undefined,
            updatedAt: now,
          }
        : i,
    );
    set({ items: next });
    persistItems(next);
  },

  remove(id) {
    const next = get().items.filter((i) => i.id !== id);
    set({ items: next });
    persistItems(next);
  },

  moveItem(itemId, targetListId) {
    const next = get().items.map((i) =>
      i.id === itemId ? { ...i, listId: targetListId, updatedAt: new Date().toISOString() } : i,
    );
    set({ items: next });
    persistItems(next);
  },

  clearPurchased(listId) {
    const targetList = listId ?? get().activeListId;
    const next = get().items.filter(
      (i) => !(i.purchased && (!targetList || i.listId === targetList)),
    );
    set({ items: next });
    persistItems(next);
  },
}));

let unpurchasedCache: {
  items: ShoppingItem[];
  listId: string | null;
  result: ShoppingItem[];
} | null = null;
export const selectUnpurchased = (s: ShoppingState): ShoppingItem[] => {
  if (
    unpurchasedCache &&
    unpurchasedCache.items === s.items &&
    unpurchasedCache.listId === s.activeListId
  ) {
    return unpurchasedCache.result;
  }
  const listId = s.activeListId;
  const result = s.items.filter((i) => !i.purchased && (!listId || i.listId === listId));
  unpurchasedCache = { items: s.items, listId: s.activeListId, result };
  return result;
};

let purchasedCache: {
  items: ShoppingItem[];
  listId: string | null;
  result: ShoppingItem[];
} | null = null;
export const selectPurchased = (s: ShoppingState): ShoppingItem[] => {
  if (
    purchasedCache &&
    purchasedCache.items === s.items &&
    purchasedCache.listId === s.activeListId
  ) {
    return purchasedCache.result;
  }
  const listId = s.activeListId;
  const result = s.items.filter((i) => i.purchased && (!listId || i.listId === listId));
  purchasedCache = { items: s.items, listId: s.activeListId, result };
  return result;
};

let activeListsCache: { lists: ShoppingList[]; result: ShoppingList[] } | null = null;
export const selectActiveLists = (s: ShoppingState): ShoppingList[] => {
  if (activeListsCache && activeListsCache.lists === s.lists) return activeListsCache.result;
  const result = s.lists.filter((l) => !l.archived);
  activeListsCache = { lists: s.lists, result };
  return result;
};

let sectionsCache: { items: ShoppingItem[]; listId: string | null; result: string[] } | null = null;
/** Distinct section names used by items in the currently active list. */
export const selectSectionsInActiveList = (s: ShoppingState): string[] => {
  if (sectionsCache && sectionsCache.items === s.items && sectionsCache.listId === s.activeListId) {
    return sectionsCache.result;
  }
  const listId = s.activeListId;
  const seen = new Set<string>();
  for (const it of s.items) {
    if (listId && it.listId !== listId) continue;
    if (it.section) seen.add(it.section);
  }
  const result = [...seen].sort();
  sectionsCache = { items: s.items, listId: s.activeListId, result };
  return result;
};
