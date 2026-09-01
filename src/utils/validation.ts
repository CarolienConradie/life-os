import { z } from 'zod';

/**
 * Zod schemas — the contract for every validated form. Paired with React Hook
 * Form via a small resolver in `utils/resolver.ts` so we avoid an extra
 * dependency.
 *
 * A schema belongs here when a form actually resolves against it. Five others
 * used to sit alongside these — for the check-in, the morning ritual, the
 * evening reflection, the profile and the retired wellness log — none of which
 * was ever wired to a resolver. An unenforced schema is worse than none: it
 * reads as the contract while the screen quietly saves whatever it likes, and
 * it drifts the moment a measure is added. Those screens hold their own state
 * and constrain their inputs directly; if one grows a resolver, its schema
 * comes back here with it.
 */

export const emailSchema = z.string().trim().email('Enter a valid email address');

export const passwordSchema = z.string().min(8, 'Use at least 8 characters');

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required'),
});

export const signUpSchema = z.object({
  displayName: z.string().trim().min(1, 'What should we call you?').max(40),
  email: emailSchema,
  password: passwordSchema,
});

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

export const habitSchema = z.object({
  name: z.string().trim().min(1, 'Name your habit').max(60),
  description: z.string().trim().max(160).optional().or(z.literal('')),
  cadence: z.enum(['daily', 'weekly']),
  targetPerPeriod: z.coerce.number().int().min(1).max(20),
  icon: z.string().min(1),
  color: z.string().min(1),
});

export const goalSchema = z.object({
  title: z.string().trim().min(1, 'Name your goal').max(120),
  description: z.string().trim().max(500).optional().or(z.literal('')),
});
