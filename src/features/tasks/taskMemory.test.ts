import type { Task } from '@/types';

import { rememberTasks, suggestTasks } from './taskMemory';

let n = 0;
const mk = (title: string, over: Partial<Task> = {}): Task =>
  ({
    id: `t${n++}`,
    title,
    category: 'home',
    recurrence: 'none',
    completed: true,
    createdAt: '2026-10-01T08:00:00.000Z',
    ...over,
  }) as Task;

const titles = (tasks: Task[], typed: string, chosen?: string) =>
  suggestTasks(rememberTasks(tasks), typed, chosen).map((r) => r.title);

describe('suggestTasks', () => {
  it('counts one title however it was typed, and keeps how it was filed last', () => {
    const [only, ...rest] = rememberTasks([
      mk('groceries', { category: 'personal' }),
      mk('Groceries ', { category: 'errands', createdAt: '2026-11-01T08:00:00.000Z' }),
    ]);
    expect(rest).toEqual([]);
    expect(only).toMatchObject({ title: 'Groceries', category: 'errands', times: 2, open: false });
  });

  it('offers titles that start with what was typed first, then the most added', () => {
    const tasks = [
      mk('Order dog food'),
      mk('Dog to the vet'),
      mk('Dog walk'),
      mk('Dog walk', { createdAt: '2026-10-02T08:00:00.000Z' }),
    ];
    expect(titles(tasks, 'dog')).toEqual(['Dog walk', 'Dog to the vet', 'Order dog food']);
  });

  it('waits for two letters, and matches the start of a word, not its middle', () => {
    expect(titles([mk('Groceries')], 'g')).toEqual([]);
    expect(titles([mk('Groceries')], 'cer')).toEqual([]);
  });

  it('leaves out repeats, which bring themselves back', () => {
    expect(titles([mk('Water the plants', { recurrence: 'weekly' })], 'water')).toEqual([]);
  });

  it('says nothing about a title already typed out and filed where it belongs', () => {
    const tasks = [mk('Groceries', { category: 'errands' })];
    expect(titles(tasks, 'groceries', 'errands')).toEqual([]);
    expect(titles(tasks, 'groceries', 'personal')).toEqual(['Groceries']);
  });

  it('knows when one is still open', () => {
    expect(rememberTasks([mk('Groceries'), mk('Groceries', { completed: false })])[0]!.open).toBe(
      true,
    );
  });
});
