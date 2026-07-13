import type { ResolverOptions } from 'react-hook-form';
import { z } from 'zod';

import { zodResolver } from './resolver';

const schema = z.object({
  title: z.string().min(1, 'Title is required'),
  count: z.number().min(0),
});

// ResolverOptions<FieldValues> with defaults so callers don't need to supply
// the internal fields/names/criteriaMode. The resolver ignores the third arg
// in our implementation but TypeScript still demands it.
const opts = {} as ResolverOptions<Record<string, unknown>>;

describe('zodResolver', () => {
  it('returns values on success', async () => {
    const resolver = zodResolver(schema);
    const result = await resolver({ title: 'hello', count: 5 }, undefined, opts);
    expect(result.values).toEqual({ title: 'hello', count: 5 });
    expect(result.errors).toEqual({});
  });

  it('returns field errors on validation failure', async () => {
    const resolver = zodResolver(schema);
    const result = await resolver({ title: '', count: -1 }, undefined, opts);
    expect(result.values).toEqual({});
    expect(result.errors.title).toBeDefined();
    expect(result.errors.title!.message).toBe('Title is required');
    expect(result.errors.count).toBeDefined();
  });

  it('handles nested path errors', async () => {
    const nested = z.object({ meta: z.object({ age: z.number().min(18) }) });
    const resolver = zodResolver(nested);
    const result = await resolver({ meta: { age: 10 } }, undefined, opts);

    expect(result.values).toEqual({});
    expect(result.errors['meta.age']).toBeDefined();
  });

  it('only reports the first error per path', async () => {
    const multi = z.object({ tags: z.array(z.string()).min(2) });
    const resolver = zodResolver(multi);
    const result = await resolver({ tags: ['only'] }, undefined, opts);

    expect(result.values).toEqual({});
    const keys = Object.keys(result.errors);
    expect(keys).toHaveLength(1);
  });
});
