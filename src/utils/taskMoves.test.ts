import type { Task } from '@/types';

import { isSlipping, movesAfter, movesLabel, slippingTasks } from './taskMoves';

const TODAY = '2026-10-20';
const AT = '2026-10-20T08:00:00.000Z';

const mk = (over: Partial<Task> = {}): Task =>
  ({
    id: 't',
    userId: 'u',
    title: 'Book the dentist',
    category: 'health',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
    ...over,
  }) as Task;

describe('movesAfter', () => {
  it('keeps a due date moved, or taken off', () => {
    expect(movesAfter(mk({ dueDate: '2026-10-20' }), { dueDate: '2026-10-23' }, AT)).toEqual([
      { field: 'due', from: '2026-10-20', to: '2026-10-23', at: AT },
    ]);
    expect(movesAfter(mk({ dueDate: '2026-10-20' }), { dueDate: undefined }, AT)).toEqual([
      { field: 'due', from: '2026-10-20', at: AT },
    ]);
  });

  it('keeps a plan moved, appended to the moves before', () => {
    const before = { field: 'due' as const, from: '2026-10-10', to: '2026-10-12', at: AT };
    expect(
      movesAfter(mk({ plannedOn: '2026-10-19', moves: [before] }), { plannedOn: TODAY }, AT),
    ).toEqual([before, { field: 'planned', from: '2026-10-19', to: TODAY, at: AT }]);
  });

  it('isn’t a move: a first date, the same date, parking, a done task, a repeat, an undo', () => {
    expect(movesAfter(mk(), { dueDate: TODAY, plannedOn: TODAY }, AT)).toBeUndefined();
    expect(movesAfter(mk({ dueDate: TODAY }), { dueDate: TODAY, title: 'x' }, AT)).toBeUndefined();
    expect(
      movesAfter(mk({ dueDate: TODAY }), { someday: true, dueDate: undefined }, AT),
    ).toBeUndefined();
    expect(
      movesAfter(mk({ dueDate: TODAY, completed: true }), { dueDate: '2026-10-25' }, AT),
    ).toBeUndefined();
    expect(
      movesAfter(mk({ recurrence: 'daily', dueDate: TODAY }), { dueDate: '2026-10-21' }, AT),
    ).toBeUndefined();
    expect(
      movesAfter(mk({ dueDate: TODAY }), { dueDate: '2026-10-25', moves: undefined }, AT),
    ).toBeUndefined();
  });
});

describe('Slipping', () => {
  const moves = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      field: 'due' as const,
      from: `2026-10-0${i + 1}`,
      to: `2026-10-0${i + 2}`,
      at: AT,
    }));

  it('says how often it moved, and from when', () => {
    expect(movesLabel(mk({ moves: moves(4) }))).toBe('Moved 4× · first due Oct 1');
    expect(
      movesLabel(mk({ moves: [{ field: 'planned', from: '2026-10-14', to: TODAY, at: AT }] })),
    ).toBe('Moved 1× · first planned Oct 14');
    expect(movesLabel(mk())).toBeUndefined();
  });

  it('is moved three times, or overdue over a week — open, unparked, not planned today', () => {
    expect(isSlipping(mk({ moves: moves(3) }), TODAY)).toBe(true);
    expect(isSlipping(mk({ moves: moves(2) }), TODAY)).toBe(false);
    expect(isSlipping(mk({ dueDate: '2026-10-12' }), TODAY)).toBe(true);
    expect(isSlipping(mk({ dueDate: '2026-10-13' }), TODAY)).toBe(false);
    expect(isSlipping(mk({ moves: moves(3), plannedOn: TODAY }), TODAY)).toBe(false);
    expect(isSlipping(mk({ moves: moves(3), someday: true }), TODAY)).toBe(false);
    expect(isSlipping(mk({ moves: moves(3), completed: true }), TODAY)).toBe(false);
    expect(isSlipping(mk({ recurrence: 'daily', dueDate: '2026-10-01' }), TODAY)).toBe(false);
  });

  it('lists the most moved first, then the longest overdue', () => {
    const list = slippingTasks(
      [
        mk({ id: 'late', dueDate: '2026-10-02' }),
        mk({ id: 'three', moves: moves(3) }),
        mk({ id: 'later', dueDate: '2026-10-09' }),
        mk({ id: 'five', moves: moves(5) }),
        mk({ id: 'fine' }),
      ],
      TODAY,
    );
    expect(list.map((t) => t.id)).toEqual(['five', 'three', 'late', 'later']);
  });
});
