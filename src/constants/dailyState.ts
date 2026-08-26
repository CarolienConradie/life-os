import type { StateMeasure, StateSlot } from '@/types';

/**
 * The daily state check-in questionnaire.
 *
 * This file is both the UI's source of truth (Phase 2 renders straight from
 * these arrays) and the research variable dictionary — the `question` text is
 * the operational definition of each variable, and changing it changes what the
 * variable means. Treat an edit here as a measurement change, not a copy tweak:
 * a variable whose wording moved mid-baseline is no longer one series.
 *
 * Every item is a 1–10 scale and every item is optional. Nothing is defaulted.
 */

export interface StateVariable {
  id: StateMeasure;
  /** Short label for charts and summaries. */
  label: string;
  /** The exact question asked. The variable's operational definition. */
  question: string;
  lowLabel: string;
  highLabel: string;
  /** True when a higher number is the less desirable direction (stress,
   *  anxiety, loneliness). Charts colour on it; analysis must not silently
   *  reverse it. */
  inverse?: boolean;
}

export const STATE_SCALE_MIN = 1;
export const STATE_SCALE_MAX = 10;

/**
 * Morning state — taken before most of the day has happened, so it reads as a
 * baseline for the day rather than a summary of it.
 */
export const MORNING_STATE_VARIABLES: StateVariable[] = [
  {
    id: 'mood',
    label: 'Mood',
    question: 'How do I feel right now?',
    lowLabel: 'Extremely low',
    highLabel: 'Excellent',
  },
  {
    id: 'energy',
    label: 'Energy',
    question: 'How much energy do I currently have?',
    lowLabel: 'Drained',
    highLabel: 'Full',
  },
  {
    id: 'stress',
    label: 'Stress',
    question: 'How stressed do I currently feel?',
    lowLabel: 'Not at all',
    highLabel: 'Extremely',
    inverse: true,
  },
  {
    id: 'anxiety',
    label: 'Anxiety',
    question: 'How anxious or on edge do I currently feel?',
    lowLabel: 'Settled',
    highLabel: 'On edge',
    inverse: true,
  },
  {
    id: 'motivation',
    label: 'Motivation',
    question: 'How motivated do I currently feel to engage with my day?',
    lowLabel: 'Not at all',
    highLabel: 'Very',
  },
  {
    id: 'sleepQuality',
    label: 'Sleep quality',
    question: 'How well do I feel I slept?',
    lowLabel: 'Badly',
    highLabel: 'Very well',
  },
  {
    id: 'restedness',
    label: 'Restedness',
    question: 'How rested do I feel?',
    lowLabel: 'Exhausted',
    highLabel: 'Fully rested',
  },
  {
    id: 'connection',
    label: 'Connection',
    question: 'How connected to other people do I feel this morning?',
    lowLabel: 'Disconnected',
    highLabel: 'Closely connected',
  },
];

/**
 * Evening state — a mix of "right now" items (mood, energy, stress, anxiety)
 * and "about today" items. They are not the same kind of question and the
 * analytical layer should not treat them as one block: the retrospective items
 * are same-day summaries of the day's behaviour, so regressing them on that
 * same day's behaviour is close to tautological.
 */
export const EVENING_STATE_VARIABLES: StateVariable[] = [
  {
    id: 'mood',
    label: 'Mood',
    question: 'How do I feel right now?',
    lowLabel: 'Extremely low',
    highLabel: 'Excellent',
  },
  {
    id: 'energy',
    label: 'Energy',
    question: 'How much energy do I have right now?',
    lowLabel: 'Drained',
    highLabel: 'Full',
  },
  {
    id: 'stress',
    label: 'Stress',
    question: 'How stressed do I feel?',
    lowLabel: 'Not at all',
    highLabel: 'Extremely',
    inverse: true,
  },
  {
    id: 'anxiety',
    label: 'Anxiety',
    question: 'How anxious or on edge do I feel?',
    lowLabel: 'Settled',
    highLabel: 'On edge',
    inverse: true,
  },
  {
    id: 'loneliness',
    label: 'Loneliness',
    question: 'How lonely did I feel today?',
    lowLabel: 'Not at all',
    highLabel: 'Very lonely',
    inverse: true,
  },
  {
    id: 'lifeSatisfaction',
    label: 'Satisfaction',
    question: 'Overall, how satisfied am I with today?',
    lowLabel: 'Not at all',
    highLabel: 'Very satisfied',
  },
  {
    id: 'selfEfficacy',
    label: 'Self-efficacy',
    question:
      'How confident do I feel in my ability to follow through on things that matter to me?',
    lowLabel: 'Not at all',
    highLabel: 'Very confident',
  },
  {
    id: 'selfTrust',
    label: 'Self-trust',
    question: 'How well did I keep the promises I made to myself today?',
    lowLabel: 'Not at all',
    highLabel: 'Fully',
  },
  {
    id: 'agency',
    label: 'Agency',
    question: 'How much did I feel in control of my actions today?',
    lowLabel: 'Not at all',
    highLabel: 'Fully in control',
  },
  {
    id: 'meaning',
    label: 'Meaning',
    question: 'How meaningful did today feel?',
    lowLabel: 'Not at all',
    highLabel: 'Deeply meaningful',
  },
  {
    id: 'connection',
    label: 'Connection',
    question: 'How connected to other people did I feel today?',
    lowLabel: 'Disconnected',
    highLabel: 'Closely connected',
  },
];

export const STATE_VARIABLES: Record<StateSlot, StateVariable[]> = {
  morning: MORNING_STATE_VARIABLES,
  evening: EVENING_STATE_VARIABLES,
};

/** The measures a given slot asks about. */
export function measuresForSlot(slot: StateSlot): StateMeasure[] {
  return STATE_VARIABLES[slot].map((v) => v.id);
}

/** Every measure the entity can hold, across both slots — the column list. */
export const ALL_STATE_MEASURES: StateMeasure[] = [
  'mood',
  'energy',
  'stress',
  'anxiety',
  'connection',
  'motivation',
  'sleepQuality',
  'restedness',
  'loneliness',
  'lifeSatisfaction',
  'selfEfficacy',
  'selfTrust',
  'agency',
  'meaning',
];
