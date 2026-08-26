import { z } from 'zod';

/**
 * Zod schemas — the contract for every form. Paired with React Hook Form via
 * a small resolver in `utils/resolver.ts` so we avoid an extra dependency.
 */

export const emailSchema = z.string().trim().email('Enter a valid email address');

export const passwordSchema = z.string().min(8, 'Use at least 8 characters');

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required'),
});
export type SignInValues = z.infer<typeof signInSchema>;

export const signUpSchema = z.object({
  displayName: z.string().trim().min(1, 'What should we call you?').max(40),
  email: emailSchema,
  password: passwordSchema,
});
export type SignUpValues = z.infer<typeof signUpSchema>;

export const taskSchema = z.object({
  title: z.string().trim().min(1, 'Give the task a name').max(120),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  category: z.string().min(1),
  priority: z.enum(['low', 'medium', 'high']),
  recurrence: z.enum([
    'none',
    'daily',
    'weekdays',
    'weekly',
    'biweekly',
    'monthly',
    'quarterly',
    'yearly',
  ]),
  dueDate: z.string().optional(),
});
export type TaskValues = z.infer<typeof taskSchema>;

export const habitSchema = z.object({
  name: z.string().trim().min(1, 'Name your habit').max(60),
  description: z.string().trim().max(160).optional().or(z.literal('')),
  cadence: z.enum(['daily', 'weekly']),
  targetPerPeriod: z.coerce.number().int().min(1).max(20),
  icon: z.string().min(1),
  color: z.string().min(1),
});
export type HabitValues = z.infer<typeof habitSchema>;

const scale10 = z.number().int().min(1).max(10);
export const wellnessSchema = z.object({
  mood: scale10,
  energy: scale10,
  focus: scale10,
  stress: scale10,
  sleepQuality: scale10,
  note: z.string().trim().max(400).optional().or(z.literal('')),
});
export type WellnessValues = z.infer<typeof wellnessSchema>;

/**
 * A daily state answer: 1–10, or explicitly unanswered.
 *
 * `null` is a legal value and is NOT coerced to a default. An unanswered item
 * that reads as a mid-scale number is indistinguishable from a reported one,
 * which is how imputed values reached the historical `wellness_checkins` rows.
 */
export const stateScaleSchema = scale10.nullable();

/** An answer as a ritual submits it: a number, an explicit clear, or untouched. */
const stateAnswer = stateScaleSchema.optional();

/** What a ritual submits. Every measure is optional at the input boundary; the
 *  store normalises "absent" to an explicit `null` before it is stored. */
export const dailyStateSchema = z.object({
  mood: stateAnswer,
  energy: stateAnswer,
  stress: stateAnswer,
  anxiety: stateAnswer,
  connection: stateAnswer,
  motivation: stateAnswer,
  sleepQuality: stateAnswer,
  restedness: stateAnswer,
  loneliness: stateAnswer,
  lifeSatisfaction: stateAnswer,
  selfEfficacy: stateAnswer,
  selfTrust: stateAnswer,
  agency: stateAnswer,
  meaning: stateAnswer,
  note: z.string().trim().max(2000).optional().or(z.literal('')),
});
export type DailyStateValues = z.infer<typeof dailyStateSchema>;

export const morningSchema = z.object({
  gratitudeList: z.array(z.string().trim().max(200)).max(3),
  dailyIntention: z.string().trim().max(200).optional().or(z.literal('')),
});
export type MorningValues = z.infer<typeof morningSchema>;

export const reflectionSchema = z.object({
  intentionLived: z.enum(['yes', 'partly', 'no']).nullable().optional(),
  wentWell: z.string().trim().max(800).optional().or(z.literal('')),
  challenged: z.string().trim().max(800).optional().or(z.literal('')),
  learned: z.string().trim().max(800).optional().or(z.literal('')),
  note: z.string().trim().max(2000).optional().or(z.literal('')),
});
export type ReflectionValues = z.infer<typeof reflectionSchema>;

export const goalSchema = z.object({
  title: z.string().trim().min(1, 'Name your goal').max(120),
  description: z.string().trim().max(500).optional().or(z.literal('')),
});
export type GoalValues = z.infer<typeof goalSchema>;

export const profileSchema = z.object({
  displayName: z.string().trim().min(1).max(40),
  habitGoal: z.coerce.number().int().min(1).max(12),
});
export type ProfileValues = z.infer<typeof profileSchema>;
