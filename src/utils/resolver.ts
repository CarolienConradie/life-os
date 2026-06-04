import type { Resolver, FieldValues } from 'react-hook-form';
import type { ZodType } from 'zod';

/**
 * Minimal Zod → React Hook Form resolver.
 *
 * Mirrors `@hookform/resolvers/zod` for our needs without the extra dependency:
 * runs `safeParse`, returns parsed values on success or a field-keyed error map
 * on failure.
 *
 * Generic on the form shape so it slots into `useForm<FormValues>` via
 * contextual inference, while accepting any `ZodType` — this lets a schema with
 * extra optional keys (e.g. a `dueDate` handled outside the form) pair with a
 * narrower form shape without per-call casts.
 */
export function zodResolver<T extends FieldValues = FieldValues>(schema: ZodType): Resolver<T> {
  return (async (values: FieldValues) => {
    const result = schema.safeParse(values);

    if (result.success) {
      return { values: result.data, errors: {} };
    }

    const errors: Record<string, { type: string; message: string }> = {};
    for (const issue of result.error.issues) {
      const path = issue.path.join('.') || 'root';
      if (!errors[path]) {
        errors[path] = { type: String(issue.code), message: issue.message };
      }
    }

    return { values: {}, errors };
  }) as Resolver<T>;
}
