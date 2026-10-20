jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { useTasksStore } from '@/store/tasksStore';
import { useUndoStore } from '@/store/undoStore';
import type { Task } from '@/types';

import { cleanSteps } from './StepsEditor';
import { stepToTaskWithUndo } from './taskUndo';

const TODAY = '2026-10-20';

beforeAll(() => {
  jest.useFakeTimers({
    now: new Date(`${TODAY}T10:00:00`),
    doNotFake: ['nextTick', 'setImmediate'],
  });
});
afterAll(() => {
  jest.useRealTimers();
});

const parent = (over: Partial<Task> = {}): Task =>
  ({
    id: 'p',
    userId: 'local',
    title: 'Plan the weekend away',
    category: 'personal',
    priority: 'high',
    recurrence: 'none',
    plannedOn: TODAY,
    completed: false,
    completedAt: null,
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
    steps: [
      { id: 'a', title: 'Book the cabin' },
      { id: 'b', title: 'Ask about the dog' },
    ],
    ...over,
  }) as Task;

beforeEach(() => {
  useUndoStore.getState().dismiss();
});

describe('steps in the store', () => {
  it('ticks a step and never finishes the task by itself', async () => {
    useTasksStore.setState({ tasks: [parent()], loaded: true });
    const { toggleStep } = useTasksStore.getState();
    await toggleStep('p', 'a', TODAY);
    await toggleStep('p', 'b', TODAY);
    const [t] = useTasksStore.getState().tasks;
    expect(t!.steps!.every((s) => s.doneOn === TODAY)).toBe(true);
    expect(t!.completed).toBe(false);
  });

  it('adds a step at the end, and not a blank one', async () => {
    useTasksStore.setState({ tasks: [parent()], loaded: true });
    await useTasksStore.getState().addStep('p', '  Pack snacks ');
    await useTasksStore.getState().addStep('p', '   ');
    expect(useTasksStore.getState().tasks[0]!.steps!.map((s) => s.title)).toEqual([
      'Book the cabin',
      'Ask about the dog',
      'Pack snacks',
    ]);
  });

  it('makes a step a task of its own, with the parent’s category and plan — and undoes it', async () => {
    useTasksStore.setState({ tasks: [parent()], loaded: true });
    await stepToTaskWithUndo('p', 'b');
    const tasks = useTasksStore.getState().tasks;
    const made = tasks.find((t) => t.title === 'Ask about the dog')!;
    expect(made).toMatchObject({ category: 'personal', priority: 'none', plannedOn: TODAY });
    expect(made.recurrence).toBe('none');
    expect(tasks.find((t) => t.id === 'p')!.steps!.map((s) => s.id)).toEqual(['a']);
    expect(useUndoStore.getState().entry?.message).toBe(
      'Made “Ask about the dog” a task of its own',
    );

    useUndoStore.getState().undo();
    await Promise.resolve();
    const after = useTasksStore.getState().tasks;
    expect(after.find((t) => t.title === 'Ask about the dog')).toBeUndefined();
    expect(after.find((t) => t.id === 'p')!.steps!.map((s) => s.id)).toEqual(['a', 'b']);
  });

  it('gives a repeat’s step no plan, its days being its own', async () => {
    useTasksStore.setState({
      tasks: [parent({ recurrence: 'weekly', dueDate: TODAY, plannedOn: undefined })],
      loaded: true,
    });
    const made = await useTasksStore.getState().stepToTask('p', 'a');
    expect(made!.plannedOn).toBeUndefined();
  });
});

describe('cleanSteps', () => {
  it('trims, drops blank rows, and says none when none are left', () => {
    expect(
      cleanSteps([
        { id: 'a', title: ' Book ', doneOn: TODAY },
        { id: 'b', title: '  ' },
      ]),
    ).toEqual([{ id: 'a', title: 'Book', doneOn: TODAY }]);
    expect(cleanSteps([{ id: 'b', title: '' }])).toBeUndefined();
  });
});
