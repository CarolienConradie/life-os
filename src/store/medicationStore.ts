import { create } from 'zustand';

import { cache, StorageKeys } from '@/services/storage';
import { useAuthStore } from './authStore';
import type { Medication, MedicationLog, MedicationLogStatus } from '@/types';
import { createId, todayISO } from '@/utils';

export interface MedicationInput {
  name: string;
  dosage: string;
  instructions?: string;
  times: string[];
  asNeeded: boolean;
  notes?: string;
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
    const med: Medication = {
      id: createId('med'),
      userId: userId() ?? 'local',
      name: input.name.trim(),
      dosage: input.dosage.trim(),
      instructions: input.instructions?.trim() || undefined,
      times: input.asNeeded ? [] : input.times,
      asNeeded: input.asNeeded,
      active: true,
      notes: input.notes?.trim() || undefined,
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
    const next = [log, ...get().logs];
    set({ logs: next });
    persistLogs(next);
  },

  removeLog(logId) {
    const next = get().logs.filter((l) => l.id !== logId);
    set({ logs: next });
    persistLogs(next);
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
    if (!med.active || med.asNeeded) continue;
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
