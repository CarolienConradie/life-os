import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useMemo } from 'react';

import { type Command, CommandPalette } from '@/components/CommandPalette';
import { captureChips } from '@/features/tasks/captureChips';
import { useTaskLists } from '@/hooks/useTaskLists';
import { selectDueOrOverdue, useTasksStore } from '@/store/tasksStore';
import { logTap } from '@/store/usageLog';
import { haptic, parseQuickTask } from '@/utils';

import type { AppStackParamList } from './types';

type Nav = NativeStackNavigationProp<AppStackParamList>;

/** Cap the number of task rows so the palette's empty state stays scannable. */
const MAX_TASK_COMMANDS = 8;

export function CommandPaletteHost() {
  const navigation = useNavigation<Nav>();
  const dueOrOverdue = useTasksStore(selectDueOrOverdue);
  const allTasks = useTasksStore((s) => s.tasks);
  const addTask = useTasksStore((s) => s.add);
  const toggleTask = useTasksStore((s) => s.toggle);
  const lists = useTaskLists();

  // Lists for a `#list` (item 12): the archived ones aren't offered.
  const categories = useMemo(() => lists.filter((l) => !l.archived), [lists]);

  // Quick capture: parse the typed text into a structured task, then jump to the
  // Tasks tab so the new item is visible. No date typed, no date: it lands in
  // Anytime, as the capture bar's does, rather than due today and red tomorrow.
  const onCreateTask = useCallback(
    (text: string) => {
      const parsed = parseQuickTask(text, categories);
      void addTask({
        title: parsed.title,
        category: parsed.category ?? 'personal',
        priority: parsed.priority ?? 'none',
        recurrence: parsed.recurrence ?? 'none',
        recurrenceDays: parsed.recurrenceDays,
        recurrenceRule: parsed.recurrenceRule,
        dueDate: parsed.dueDate,
        dueTime: parsed.dueTime,
        tags: parsed.tags,
        estimateMinutes: parsed.estimateMinutes,
      });
      logTap('task.capture.palette');
      haptic.success();
      navigation.navigate('Tabs', { screen: 'Tasks' });
    },
    [addTask, categories, navigation],
  );

  // "“email Sam” · Tomorrow · 9:00 AM · Work": the capture bar's chips, in words.
  const captureLabel = useCallback(
    (text: string) => {
      const parsed = parseQuickTask(text, categories);
      const readings = captureChips(parsed, categories).map((c) => c.label);
      return [`“${parsed.title}”`, ...readings].join(' · ');
    },
    [categories],
  );

  // One "Complete" + one "Open" row per actionable (due/overdue) task, so the
  // most common actions are reachable without leaving the keyboard.
  const taskCommands = useMemo<Command[]>(() => {
    const out: Command[] = [];
    for (const t of dueOrOverdue.filter((x) => !x.completed).slice(0, MAX_TASK_COMMANDS)) {
      out.push({
        id: `complete-${t.id}`,
        group: 'Tasks',
        icon: 'checkmark-circle-outline',
        label: `Complete: ${t.title}`,
        keywords: ['task', 'done', 'complete', t.title],
        onRun: () => {
          void toggleTask(t.id);
          haptic.success();
        },
      });
      out.push({
        id: `open-${t.id}`,
        group: 'Tasks',
        icon: 'open-outline',
        label: `Open: ${t.title}`,
        keywords: ['task', 'edit', t.title],
        onRun: () => navigation.navigate('TaskDetail', { taskId: t.id }),
      });
    }
    // Any other open task, found by typing its name: the palette could reach
    // only what was due today.
    const listed = new Set(dueOrOverdue.map((t) => t.id));
    for (const t of allTasks) {
      if (t.completed || listed.has(t.id)) continue;
      out.push({
        id: `find-${t.id}`,
        group: 'Tasks',
        icon: 'open-outline',
        label: `Open: ${t.title}`,
        keywords: ['task', ...(t.tags ?? [])],
        searchOnly: true,
        onRun: () => navigation.navigate('TaskDetail', { taskId: t.id }),
      });
    }
    return out;
  }, [dueOrOverdue, allTasks, toggleTask, navigation]);

  const navCommands: Command[] = [
    {
      id: 'go-today',
      group: 'Navigate',
      icon: 'aperture-outline',
      label: 'Go to Today',
      hint: 'Dashboard',
      keywords: ['dashboard', 'home'],
      onRun: () => navigation.navigate('Tabs', { screen: 'Dashboard' } as never),
    },
    {
      id: 'go-tasks',
      group: 'Navigate',
      icon: 'checkmark-circle-outline',
      label: 'Go to Tasks',
      onRun: () => navigation.navigate('Tabs', { screen: 'Tasks' } as never),
    },
    {
      id: 'go-plan',
      group: 'Navigate',
      icon: 'calendar-outline',
      label: 'Go to Plan',
      hint: 'The day, hour by hour',
      keywords: ['timeline', 'schedule', 'day'],
      onRun: () => navigation.navigate('Tabs', { screen: 'Timeline' } as never),
    },
    {
      id: 'go-habits',
      group: 'Navigate',
      icon: 'repeat-outline',
      label: 'Go to Habits',
      onRun: () => navigation.navigate('Tabs', { screen: 'Habits' } as never),
    },
    {
      id: 'go-routines',
      group: 'Navigate',
      icon: 'time-outline',
      label: 'Go to Routines',
      onRun: () => navigation.navigate('Tabs', { screen: 'Routines' } as never),
    },
    {
      id: 'go-history',
      group: 'Navigate',
      icon: 'journal-outline',
      label: 'Go to History',
      hint: 'Past days',
      keywords: ['archive', 'past'],
      onRun: () => navigation.navigate('Tabs', { screen: 'History' } as never),
    },
    {
      id: 'go-analytics',
      group: 'Navigate',
      icon: 'trending-up-outline',
      label: 'Go to Analytics',
      keywords: ['insights', 'patterns', 'stats'],
      onRun: () => navigation.navigate('Analytics'),
    },
    {
      id: 'weekly-review',
      group: 'Navigate',
      icon: 'calendar-clear-outline',
      label: 'Weekly review',
      hint: 'Overdue · Slipping · The week ahead',
      keywords: ['review', 'week', 'plan', 'overdue'],
      onRun: () => navigation.navigate('WeeklyReview'),
    },
    {
      id: 'morning',
      group: 'Rituals',
      icon: 'partly-sunny-outline',
      label: 'Morning mindset',
      hint: 'Gratitude · Affirmation · Intention',
      keywords: ['gratitude', 'affirmation', 'intention'],
      onRun: () => navigation.navigate('MorningMindset'),
    },
    {
      id: 'quickmood',
      group: 'Rituals',
      icon: 'happy-outline',
      label: 'Quick mood check-in',
      keywords: ['mood', 'emotion', 'feeling'],
      onRun: () => navigation.navigate('QuickMood'),
    },
    {
      id: 'evening',
      group: 'Rituals',
      icon: 'moon-outline',
      label: 'Evening reflection',
      keywords: ['reflect', 'review'],
      onRun: () => navigation.navigate('Reflection'),
    },

    {
      id: 'profile',
      group: 'Settings',
      icon: 'person-outline',
      label: 'Profile',
      onRun: () => navigation.navigate('Profile'),
    },
    {
      id: 'settings',
      group: 'Settings',
      icon: 'settings-outline',
      label: 'Settings',
      onRun: () => navigation.navigate('Settings'),
    },
    {
      id: 'notifications',
      group: 'Settings',
      icon: 'notifications-outline',
      label: 'Notification settings',
      onRun: () => navigation.navigate('NotificationSettings'),
    },
  ];

  // Tasks group first (most actionable), then navigation/rituals/settings.
  const commands = [...taskCommands, ...navCommands];

  return (
    <CommandPalette commands={commands} onCreateTask={onCreateTask} captureLabel={captureLabel} />
  );
}
