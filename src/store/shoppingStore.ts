import { create } from 'zustand';

import { cache, StorageKeys } from '@/services/storage';
import { useAuthStore } from './authStore';
import type { ShoppingCategory, ShoppingItem } from '@/types';
import { createId } from '@/utils';

export interface ShoppingItemInput {
  name: string;
  quantity?: string;
  category: ShoppingCategory;
  notes?: string;
}

interface ShoppingState {
  items: ShoppingItem[];
  loaded: boolean;
  load: () => Promise<void>;
  add: (input: ShoppingItemInput) => void;
  update: (id: string, patch: Partial<Omit<ShoppingItem, 'id' | 'userId' | 'createdAt'>>) => void;
  togglePurchased: (id: string) => void;
  remove: (id: string) => void;
  clearPurchased: () => void;
}

function userId(): string | null {
  return useAuthStore.getState().session?.user.id ?? useAuthStore.getState().profile?.id ?? null;
}

function persist(items: ShoppingItem[]) {
  void cache.set(StorageKeys.shopping, items);
}

export const useShoppingStore = create<ShoppingState>((set, get) => ({
  items: [],
  loaded: false,

  async load() {
    const cached = await cache.get<ShoppingItem[]>(StorageKeys.shopping);
    if (cached) set({ items: cached });
    set({ loaded: true });
  },

  add(input) {
    const now = new Date().toISOString();
    const item: ShoppingItem = {
      id: createId('shop'),
      userId: userId() ?? 'local',
      name: input.name.trim(),
      quantity: input.quantity?.trim() || undefined,
      category: input.category,
      notes: input.notes?.trim() || undefined,
      purchased: false,
      createdAt: now,
      updatedAt: now,
    };
    const next = [item, ...get().items];
    set({ items: next });
    persist(next);
  },

  update(id, patch) {
    const next = get().items.map((i) =>
      i.id === id ? { ...i, ...patch, updatedAt: new Date().toISOString() } : i
    );
    set({ items: next });
    persist(next);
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
        : i
    );
    set({ items: next });
    persist(next);
  },

  remove(id) {
    const next = get().items.filter((i) => i.id !== id);
    set({ items: next });
    persist(next);
  },

  clearPurchased() {
    const next = get().items.filter((i) => !i.purchased);
    set({ items: next });
    persist(next);
  },
}));

export const selectUnpurchased = (s: ShoppingState) => s.items.filter((i) => !i.purchased);
export const selectPurchased = (s: ShoppingState) => s.items.filter((i) => i.purchased);
