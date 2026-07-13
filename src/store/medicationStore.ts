import { create } from 'zustand';

import { cache, StorageKeys } from '@/services/storage';
import type {
  Medication,
  MedicationFrequency,
  MedicationLog,
  MedicationLogStatus,
  MedicationRefill,
} from '@/types';
import { createId, daysBetween, todayISO } from '@/utils';

import { useAuthStore } from './authStore';

export interface MedicationInput {
  name: string;
  dosage?: string;
  instructions?: string;
  times: string[];
  frequency: MedicationFrequency;
  weekdays?: number[];
  intervalDays?: number;
  intervalStartDate?: string;
  notes?: string;
  quantityRemaining?: number;
  refillThreshold?: number;
}

interface MedicationState {
  medications: Medication[];
  logs: MedicationLog[];
  loaded: boolean;
  load: () => Promise<void>;
  add: (input: MedicationInput) => void;
  update: (id: string, patch: Partial<Omit<Medication, 'id' | 'userId' | 'createdAt'>>) => void;
  archive: (id: string) => void;
  remove: (id: string) => void;
  logDose: (
    medicationId: string,
    scheduledTime: string,
    status: MedicationLogStatus,
    notes?: string
  ) => void;
  removeLog: (logId: string) => void;
  /** Add stock to a medication (e.g. after picking up a prescription refill). */
  refill: (medicationId: string, quantity: number, notes?: string) => void;
  /** Manually set the current remaining quantity. */
  setQuantity: (medicationId: string, quantity: number | undefined) => void;
}

function userId(): string | null {
  return useAuthStore.getState().session?.user.id ?? useAuthStore.getState().profile?.id ?? null;
}

function persistMeds(medications: Medication[]) {
  void cache.set(StorageKeys.medications, medications);
}

function persistLogs(logs: MedicationLog[]) {
  void cache.set(StorageKeys.medicationLogs, logs);
}

export const useMedicationStore = create<MedicationState>((set, get) => ({
  medications: [],
  logs: [],
  loaded: false,

  async load() {
    const cachedMeds = await cache.get<Medication[]>(StorageKeys.medications);
    const cachedLogs = await cache.get<MedicationLog[]>(StorageKeys.medicationLogs);
    set({
      medications: cachedMeds ?? [],
      logs: cachedLogs ?? [],
      loaded: true,
    });
  },

  add(input) {
    const now = new Date().toISOString();
    const asNeeded = input.frequency === 'asNeeded';
    const med: Medication = {
      id: createId('med'),
      userId: userId() ?? 'local',
      name: input.name.trim(),
      dosage: input.dosage?.trim() ?? '',
      instructions: input.instructions?.trim() || undefined,
      times: asNeeded ? [] : input.times,
      frequency: input.frequency,
      weekdays: input.frequency === 'weekdays' ? input.weekdays : undefined,
      intervalDays: input.frequency === 'interval' ? input.intervalDays : undefined,
      intervalStartDate:
        input.frequency === 'interval'
          ? input.intervalStartDate ?? todayISO()
          : undefined,
      asNeeded,
      active: true,
      notes: input.notes?.trim() || undefined,
      quantityRemaining: input.quantityRemaining,
      refillThreshold: input.refillThreshold,
      refillHistory: [],
      createdAt: now,
      updatedAt: now,
    };
    const next = [med, ...get().medications];
    set({ medications: next });
    persistMeds(next);
  },

  update(id, patch) {
    const next = get().medications.map((m) =>
      m.id === id ? { ...m, ...patch, updatedAt: new Date().toISOString() } : m
    );
    set({ medications: next });
    persistMeds(next);
  },

  archive(id) {
    const next = get().medications.map((m) =>
      m.id === id ? { ...m, active: false, updatedAt: new Date().toISOString() } : m
    );
    set({ medications: next });
    persistMeds(next);
  },

  remove(id) {
    const nextMeds = get().medications.filter((m) => m.id !== id);
    const nextLogs = get().logs.filter((l) => l.medicationId !== id);
    set({ medications: nextMeds, logs: nextLogs });
    persistMeds(nextMeds);
    persistLogs(nextLogs);
  },

  logDose(medicationId, scheduledTime, status, notes) {
    const now = new Date().toISOString();
    const log: MedicationLog = {
      id: createId('mlog'),
      medicationId,
      userId: userId() ?? 'local',
      scheduledTime,
      date: todayISO(),
      status,
      takenAt: now,
      notes: notes?.trim() || undefined,
    };
    const nextLogs = [log, ...get().logs];
    set({ logs: nextLogs });
    persistLogs(nextLogs);

    // Decrement remaining inventory when the dose was actually taken.
    if (status === 'taken') {
      const nextMeds = get().medications.map((m) => {
        if (m.id !== medicationId || m.quantityRemaining == null) return m;
        return { ...m, quantityRemaining: Math.max(0, m.quantityRemaining - 1), updatedAt: now };
      });
      set({ medications: nextMeds });
      persistMeds(nextMeds);
    }
  },

  removeLog(logId) {
    const log = get().logs.find((l) => l.id === logId);
    const nextLogs = get().logs.filter((l) => l.id !== logId);
    set({ logs: nextLogs });
    persistLogs(nextLogs);
    // Restore inventory if the removed log recorded a taken dose.
    if (log && log.status === 'taken') {
      const now = new Date().toISOString();
      const nextMeds = get().medications.map((m) => {
        if (m.id !== log.medicationId || m.quantityRemaining == null) return m;
        return { ...m, quantityRemaining: m.quantityRemaining + 1, updatedAt: now };
      });
      set({ medications: nextMeds });
      persistMeds(nextMeds);
    }
  },

  refill(medicationId, quantity, notes) {
    const now = new Date().toISOString();
    const refill: MedicationRefill = {
      id: createId('mrefill'),
      quantity,
      date: todayISO(),
      notes: notes?.trim() || undefined,
    };
    const nextMeds = get().medications.map((m) => {
      if (m.id !== medicationId) return m;
      const currentQty = m.quantityRemaining ?? 0;
      return {
        ...m,
        quantityRemaining: currentQty + quantity,
        refillHistory: [refill, ...(m.refillHistory ?? [])],
        updatedAt: now,
      };
    });
    set({ medications: nextMeds });
    persistMeds(nextMeds);
  },

  setQuantity(medicationId, quantity) {
    const now = new Date().toISOString();
    const nextMeds = get().medications.map((m) =>
      m.id === medicationId ? { ...m, quantityRemaining: quantity, updatedAt: now } : m
    );
    set({ medications: nextMeds });
    persistMeds(nextMeds);
  },
}));

// Memoise derived selectors so their reference stays stable while inputs are
// unchanged — otherwise React's useSyncExternalStore warns about non-cached
// getSnapshot results (and can loop).

let activeCache: { source: Medication[]; result: Medication[] } | null = null;
export const selectActiveMedications = (s: MedicationState): Medication[] => {
  if (activeCache && activeCache.source === s.medications) return activeCache.result;
  const result = s.medications.filter((m) => m.active);
  activeCache = { source: s.medications, result };
  return result;
};

let logsCache: { source: MedicationLog[]; date: string; result: MedicationLog[] } | null = null;
export const selectTodayLogs = (s: MedicationState): MedicationLog[] => {
  const today = todayISO();
  if (logsCache && logsCache.source === s.logs && logsCache.date === today) return logsCache.result;
  const result = s.logs.filter((l) => l.date === today);
  logsCache = { source: s.logs, date: today, result };
  return result;
};

let pendingCache: {
  meds: Medication[];
  logs: MedicationLog[];
  date: string;
  result: { medication: Medication; time: string }[];
} | null = null;

let refillCache: { source: Medication[]; result: Medication[] } | null = null;
/** Active meds whose remaining quantity has fallen at or below their refill threshold. */
export const selectRefillsNeeded = (s: MedicationState): Medication[] => {
  if (refillCache && refillCache.source === s.medications) return refillCache.result;
  const result = s.medications.filter(
    (m) =>
      m.active &&
      m.quantityRemaining != null &&
      m.refillThreshold != null &&
      m.quantityRemaining <= m.refillThreshold
  );
  refillCache = { source: s.medications, result };
  return result;
};

/** Whether a medication is scheduled to be taken on the given date. */
export function isScheduledOn(med: Medication, dateISO: string): boolean {
  // Effective frequency: legacy rows may have `asNeeded: true` without a
  // `frequency` set, or no frequency at all (treat as daily).
  const freq: MedicationFrequency = med.frequency ?? (med.asNeeded ? 'asNeeded' : 'daily');
  if (freq === 'asNeeded') return false;
  if (freq === 'daily') return true;
  if (freq === 'weekdays') {
    if (!med.weekdays || med.weekdays.length === 0) return false;
    const day = new Date(`${dateISO}T00:00:00`).getDay();
    return med.weekdays.includes(day);
  }
  if (freq === 'interval') {
    const interval = med.intervalDays ?? 0;
    if (interval <= 0) return false;
    const anchor = med.intervalStartDate ?? med.createdAt.slice(0, 10);
    const diff = daysBetween(anchor, dateISO);
    return diff >= 0 && diff % interval === 0;
  }
  return false;
}

/** Compute which scheduled doses for today have NOT yet been logged. */
export function selectTodayPendingDoses(s: MedicationState): {
  medication: Medication;
  time: string;
}[] {
  const today = todayISO();
  if (
    pendingCache &&
    pendingCache.meds === s.medications &&
    pendingCache.logs === s.logs &&
    pendingCache.date === today
  ) {
    return pendingCache.result;
  }
  const todayLogs = s.logs.filter((l) => l.date === today);
  const pending: { medication: Medication; time: string }[] = [];
  for (const med of s.medications) {
    if (!med.active) continue;
    if (!isScheduledOn(med, today)) continue;
    for (const time of med.times) {
      const logged = todayLogs.some(
        (l) => l.medicationId === med.id && l.scheduledTime === time
      );
      if (!logged) pending.push({ medication: med, time });
    }
  }
  const result = pending.sort((a, b) => a.time.localeCompare(b.time));
  pendingCache = { meds: s.medications, logs: s.logs, date: today, result };
  return result;
}
