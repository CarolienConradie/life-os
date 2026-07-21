import type { CyclePhase, FlowIntensity } from '@/types';

/**
 * Phase identity + supportive copy. Calm, encouraging, never clinical — the
 * point is grace, not diagnosis. Colours reuse the warm palette already used by
 * goal types so the cycle UI feels at home.
 */
export interface CyclePhaseMeta {
  id: CyclePhase;
  label: string;
  icon: string; // Ionicons name
  color: string;
  /** One-line, kind note shown on the dashboard + cycle screen. */
  note: string;
}

export const CYCLE_PHASES: CyclePhaseMeta[] = [
  {
    id: 'menstrual',
    label: 'Menstrual',
    icon: 'water-outline',
    color: '#B5677D',
    note: 'Your period — rest is productive. Be gentle with yourself today.',
  },
  {
    id: 'follicular',
    label: 'Follicular',
    icon: 'leaf-outline',
    color: '#7E9B8A',
    note: 'Energy is rising — a good time to begin things.',
  },
  {
    id: 'ovulatory',
    label: 'Ovulatory',
    icon: 'sunny-outline',
    color: '#C29A3B',
    note: 'You’re likely at your peak. Make it count.',
  },
  {
    id: 'luteal',
    label: 'Luteal',
    icon: 'moon-outline',
    color: '#8A7CA8',
    note: 'Energy may dip. Lower the bar and be kind to yourself.',
  },
];

export const PHASE_BY_ID: Record<CyclePhase, CyclePhaseMeta> = CYCLE_PHASES.reduce(
  (acc, p) => {
    acc[p.id] = p;
    return acc;
  },
  {} as Record<CyclePhase, CyclePhaseMeta>,
);

export interface FlowOption {
  id: FlowIntensity;
  label: string;
  /** Number of drop icons to show as a visual density cue (1–3). */
  drops: number;
}

export const FLOW_OPTIONS: FlowOption[] = [
  { id: 'light', label: 'Light', drops: 1 },
  { id: 'medium', label: 'Medium', drops: 2 },
  { id: 'heavy', label: 'Heavy', drops: 3 },
];

/** Symptoms are split into physical + emotional buckets in the UI so the log
 *  form reads like a check-in rather than a wall of chips. Keep IDs stable —
 *  they're persisted in PeriodEntry.symptoms. */
export type SymptomGroup = 'physical' | 'feeling';

export interface SymptomOption {
  id: string;
  label: string;
  group: SymptomGroup;
  icon: string; // Ionicons name
}

export const SYMPTOM_OPTIONS: SymptomOption[] = [
  // Physical
  { id: 'cramps', label: 'Cramps', group: 'physical', icon: 'flash-outline' },
  { id: 'headache', label: 'Headache', group: 'physical', icon: 'medical-outline' },
  { id: 'bloating', label: 'Bloating', group: 'physical', icon: 'ellipse-outline' },
  { id: 'fatigue', label: 'Fatigue', group: 'physical', icon: 'battery-half-outline' },
  { id: 'tender', label: 'Tender breasts', group: 'physical', icon: 'heart-outline' },
  { id: 'backache', label: 'Backache', group: 'physical', icon: 'body-outline' },
  { id: 'nausea', label: 'Nausea', group: 'physical', icon: 'water-outline' },
  { id: 'acne', label: 'Acne', group: 'physical', icon: 'radio-button-on-outline' },
  { id: 'cravings', label: 'Cravings', group: 'physical', icon: 'restaurant-outline' },
  // Emotional / feelings
  { id: 'mood', label: 'Mood swings', group: 'feeling', icon: 'partly-sunny-outline' },
  { id: 'happy', label: 'Happy', group: 'feeling', icon: 'sunny-outline' },
  { id: 'calm', label: 'Calm', group: 'feeling', icon: 'leaf-outline' },
  { id: 'sad', label: 'Sad', group: 'feeling', icon: 'rainy-outline' },
  { id: 'anxious', label: 'Anxious', group: 'feeling', icon: 'pulse-outline' },
  { id: 'irritable', label: 'Irritable', group: 'feeling', icon: 'thunderstorm-outline' },
];

export const SYMPTOM_LABEL: Record<string, string> = SYMPTOM_OPTIONS.reduce(
  (acc, s) => {
    acc[s.id] = s.label;
    return acc;
  },
  {} as Record<string, string>,
);

/** Shown wherever predictions / fertility appear — important, non-negotiable. */
export const CYCLE_CAVEAT =
  'Estimates from your own logged cycles — not a method of contraception or a medical tool.';

/**
 * Calendar marker colours, derived from the phase palette above so the legend,
 * dots and rings can never drift apart from the phase definitions.
 */
export const CYCLE_MARKER_COLORS = {
  period: PHASE_BY_ID.menstrual.color,
  ovulation: PHASE_BY_ID.ovulatory.color,
} as const;
