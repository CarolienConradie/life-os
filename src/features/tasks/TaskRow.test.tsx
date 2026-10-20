jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { render, screen } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet, type TextStyle } from 'react-native';

import type { ISODateString, Task, TaskLogEntry } from '@/types';
import { addDays, todayISO } from '@/utils';

import { TaskRow } from './TaskRow';

const TODAY = todayISO();

function task(over: Partial<Task> = {}): Task {
  const now = new Date().toISOString();
  return {
    id: 't1',
    userId: 'u',
    title: 'Run on Prom',
    category: 'workout',
    priority: 'none',
    recurrence: 'none',
    dueDate: TODAY,
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    ...over,
  } as Task;
}

function renderRow(
  over: Partial<Task> = {},
  occurrence?: { date: ISODateString; log: TaskLogEntry },
) {
  return render(
    <TaskRow
      task={task(over)}
      occurrenceDate={occurrence?.date}
      occurrenceLog={occurrence?.log}
      onToggle={jest.fn()}
    />,
  );
}

/** Whether the title is struck through — the "this is settled" signal. The
 *  style arrives nested, so it has to be flattened before it can be read. */
function titleIsStruck(title = 'Run on Prom'): boolean {
  const flat = StyleSheet.flatten(screen.getByText(title).props.style) as TextStyle;
  return flat?.textDecorationLine === 'line-through';
}

/**
 * A row is either asking you for something or it is not, and the title carries
 * that. Anything settled for the day — done, set aside, owned as missed —
 * reads the same way, because the question has been answered either way.
 */
describe('TaskRow — settled rows stop asking', () => {
  it('strikes through a completed task', () => {
    renderRow({ completed: true, completedAt: new Date(`${TODAY}T09:00:00`).toISOString() });
    expect(titleIsStruck()).toBe(true);
  });

  it('strikes through a skipped occurrence', () => {
    // The one that prompted this: a skipped row rendered at full contrast with
    // no strike, so a decision already made kept looking like a line still
    // waiting to be ticked.
    renderRow(
      { recurrence: 'daily' },
      {
        date: TODAY,
        log: { date: TODAY, status: 'skipped', completedAt: `${TODAY}T08:40:00.000Z` },
      },
    );
    expect(titleIsStruck()).toBe(true);
    expect(screen.getByText('Skipped')).toBeTruthy();
  });

  it('strikes through a missed occurrence, and calls it passed — an absence, not a verdict', () => {
    renderRow(
      { recurrence: 'daily' },
      {
        date: TODAY,
        log: { date: TODAY, status: 'missed', completedAt: `${TODAY}T23:59:00.000Z` },
      },
    );
    expect(titleIsStruck()).toBe(true);
    expect(screen.getByText('Passed')).toBeTruthy();
    expect(screen.queryByText('Missed')).toBeNull();
  });

  it('leaves an open task alone', () => {
    renderRow();
    expect(titleIsStruck()).toBe(false);
  });

  it('drops the time and the reminder once the row is settled', () => {
    // Both still read as "scheduled, pending" on a row you have already
    // answered for today.
    renderRow(
      { recurrence: 'daily', dueTime: '15:30', reminderEnabled: true },
      {
        date: TODAY,
        log: { date: TODAY, status: 'skipped', completedAt: `${TODAY}T08:40:00.000Z` },
      },
    );
    expect(screen.queryByText('3:30 PM')).toBeNull();
    expect(screen.queryByText('Reminder')).toBeNull();
  });

  it('keeps them on an open task', () => {
    renderRow({ dueTime: '15:30', reminderEnabled: true });
    expect(screen.getByText('3:30 PM')).toBeTruthy();
    expect(screen.getByText('Reminder')).toBeTruthy();
  });
});

/**
 * The completion date earns its place only when it is not today's.
 *
 * A struck-through title under a filled checkbox has already said "done"; on
 * today's list "Done Today" said it a second time, in the row where it carried
 * the least.
 */
describe('TaskRow — the completion stamp', () => {
  it('says nothing extra for a task finished today', () => {
    renderRow({ completed: true, completedAt: new Date(`${TODAY}T09:00:00`).toISOString() });
    expect(screen.queryByText(/^Done /)).toBeNull();
  });

  it('names the day for a task finished earlier', () => {
    renderRow({
      completed: true,
      dueDate: addDays(TODAY, -2),
      completedAt: new Date(`${addDays(TODAY, -2)}T09:00:00`).toISOString(),
    });
    expect(screen.getByText('Done 2d ago')).toBeTruthy();
  });
});

describe('TaskRow — a plan beside a deadline (0065)', () => {
  it('says it is planned today, and spells the due date out as the deadline', () => {
    renderRow({ plannedOn: TODAY, dueDate: addDays(TODAY, 5) });
    expect(screen.getByText('Planned today')).toBeTruthy();
    expect(screen.getByText('Due in 5d')).toBeTruthy();
  });

  it('says Someday on a parked task', () => {
    renderRow({ someday: true, dueDate: undefined });
    expect(screen.getByText('Someday')).toBeTruthy();
  });
});
