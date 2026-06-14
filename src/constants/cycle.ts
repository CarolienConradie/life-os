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
  {} as Record<CyclePhase, CyclePhaseMeta>
);

export const FLOW_OPTIONS: { id: FlowIntensity; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'medium', label: 'Medium' },
  { id: 'heavy', label: 'Heavy' },
];

export const SYMPTOM_OPTIONS: { id: string; label: string }[] = [
  { id: 'cramps', label: 'Cramps' },
  { id: 'headache', label: 'Headache' },
  { id: 'bloating', label: 'Bloating' },
  { id: 'fatigue', label: 'Fatigue' },
  { id: 'mood', label: 'Mood swings' },
  { id: 'tender', label: 'Tender breasts' },
  { id: 'backache', label: 'Backache' },
  { id: 'nausea', label: 'Nausea' },
  { id: 'acne', label: 'Acne' },
  { id: 'cravings', label: 'Cravings' },
];

export const SYMPTOM_LABEL: Record<string, string> = SYMPTOM_OPTIONS.reduce(
  (acc, s) => {
    acc[s.id] = s.label;
    return acc;
  },
  {} as Record<string, string>
);

/** Shown wherever predictions / fertility appear — important, non-negotiable. */
export const CYCLE_CAVEAT =
  'Estimates from your own logged cycles — not a method of contraception or a medical tool.';
