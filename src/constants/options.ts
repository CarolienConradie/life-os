import { FocusArea, WellnessPriority } from '@/types';

/**
 * Curated option sets used across onboarding and profile editing.
 * Kept declarative so screens stay presentational.
 */

export interface Option<T extends string> {
  id: T;
  label: string;
  description: string;
  icon: string; // Ionicons name
}

export const FOCUS_AREAS: Option<FocusArea>[] = [
  {
    id: 'health',
    label: 'Health & Body',
    description: 'Movement, sleep, nourishment',
    icon: 'leaf-outline',
  },
  {
    id: 'mind',
    label: 'Mind & Calm',
    description: 'Focus, stress, mental clarity',
    icon: 'cloud-outline',
  },
  {
    id: 'work',
    label: 'Work & Craft',
    description: 'Deep work, goals, progress',
    icon: 'briefcase-outline',
  },
  {
    id: 'relationships',
    label: 'Relationships',
    description: 'Connection, presence, care',
    icon: 'people-outline',
  },
  {
    id: 'growth',
    label: 'Growth & Learning',
    description: 'Reading, skills, curiosity',
    icon: 'book-outline',
  },
  {
    id: 'finances',
    label: 'Finances',
    description: 'Budget, saving, intention',
    icon: 'wallet-outline',
  },
  {
    id: 'creativity',
    label: 'Creativity',
    description: 'Making, expressing, play',
    icon: 'color-palette-outline',
  },
  {
    id: 'home',
    label: 'Home & Space',
    description: 'Order, comfort, environment',
    icon: 'home-outline',
  },
];

export const WELLNESS_PRIORITIES: Option<WellnessPriority>[] = [
  { id: 'sleep', label: 'Sleep', description: 'Rest & recovery', icon: 'moon-outline' },
  { id: 'energy', label: 'Energy', description: 'Vitality through the day', icon: 'flash-outline' },
  { id: 'mood', label: 'Mood', description: 'Emotional balance', icon: 'happy-outline' },
  { id: 'stress', label: 'Stress', description: 'Calm & regulation', icon: 'pulse-outline' },
  { id: 'movement', label: 'Movement', description: 'Active body', icon: 'walk-outline' },
  { id: 'nutrition', label: 'Nutrition', description: 'Nourishment', icon: 'nutrition-outline' },
  { id: 'focus', label: 'Focus', description: 'Mental clarity', icon: 'eye-outline' },
  { id: 'connection', label: 'Connection', description: 'Social wellbeing', icon: 'heart-outline' },
];

export interface RoutineTimeOption {
  id: 'morning' | 'midday' | 'afternoon' | 'evening' | 'night';
  label: string;
  range: string;
  icon: string;
}

export const ROUTINE_TIMES: RoutineTimeOption[] = [
  { id: 'morning', label: 'Morning', range: '6–9am', icon: 'sunny-outline' },
  { id: 'midday', label: 'Midday', range: '11am–1pm', icon: 'partly-sunny-outline' },
  { id: 'afternoon', label: 'Afternoon', range: '2–5pm', icon: 'cafe-outline' },
  { id: 'evening', label: 'Evening', range: '6–9pm', icon: 'moon-outline' },
  { id: 'night', label: 'Night', range: '9pm+', icon: 'bed-outline' },
];

export const MOOD_SCALE = [
  { value: 1, label: 'Low', emoji: '🌧' },
  { value: 2, label: 'Off', emoji: '🌥' },
  { value: 3, label: 'Okay', emoji: '⛅️' },
  { value: 4, label: 'Good', emoji: '🌤' },
  { value: 5, label: 'Bright', emoji: '☀️' },
] as const;
