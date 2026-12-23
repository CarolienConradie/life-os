import Ionicons from '@expo/vector-icons/Ionicons';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  type GestureResponderEvent,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { Divider } from '@/components/Divider';
import { DraggableList } from '@/components/DraggableList';
import { EmptyState } from '@/components/EmptyState';
import { Input } from '@/components/Input';
import { Pressable } from '@/components/Pressable';
import { Screen } from '@/components/Screen';
import { SegmentedControl } from '@/components/SegmentedControl';
import { SheetOrModal } from '@/components/SheetOrModal';
import { SkeletonList } from '@/components/Skeleton';
import { Text } from '@/components/Text';
import { WebDraggable, WebDropZone } from '@/components/WebDrag';
import { SORT_OPTIONS, type TaskSortKey } from '@/constants/tasks';
import { radius, spacing } from '@/constants/theme';
import {
  buildSections,
  type CategoryFilter,
  makeComparator,
  QuickCapture,
  type RecurrenceScope,
  RecurrenceScopeSheet,
  RescheduleSheet,
  searchSections,
  searchTerm,
  SlippingSheet,
  TaskActionsSheet,
  TaskComposer,
  TaskPage,
  TaskRow,
  TaskSkipSheet,
  type TaskView,
} from '@/features';
import {
  rangeBetween,
  TASK_KEYS_HINT,
  type TaskKeyAction,
  taskKeyAction,
} from '@/features/tasks/taskKeys';
import { changeTasksWithUndo, deleteTasksWithUndo, taskCount } from '@/features/tasks/taskUndo';
import type { SectionItem } from '@/features/tasks/taskViews';
import { useCompletionGrace } from '@/hooks/useCompletionGrace';
import { useResponsive } from '@/hooks/useResponsive';
import { useTaskLists } from '@/hooks/useTaskLists';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { type SavedTaskFilter, useSettingsStore } from '@/store/settingsStore';
import { type NewTaskInput, selectAllTags, useTasksStore } from '@/store/tasksStore';
import { useToday } from '@/store/todayStore';
import type { ISODateString, Task, TaskCategory } from '@/types';
import {
  addDays,
  animateLayout,
  bucketTasksForDay,
  createId,
  dayInWords,
  formatDuration,
  isPlannedOn,
  isTaskDoneOn,
  slippingTasks,
  taskAsOn,
  todayISO,
} from '@/utils';
import { hasMouse } from '@/utils/pointer';
import { isRecurring, logForDate, type TaskOccurrence } from '@/utils/recurrence';

const SECTION_TONE: Record<
  NonNullable<ReturnType<typeof buildSections>[number]['accent']>,
  'danger' | 'textMuted'
> = {
  danger: 'danger',
  accent: 'textMuted',
  muted: 'textMuted',
};

/** Rough time on the plate: the tasks under this heading, as each reads that
 *  day. Of these ones: a list chosen used to keep the whole day's total. */
function minutesIn(items: SectionItem[], day: string): number {
  return items.reduce(
    (sum, item) => sum + ('task' in item ? 0 : (taskAsOn(item, day).estimateMinutes ?? 0)),
    0,
  );
}

export function TasksScreen() {
  const theme = useTheme();
  const { isCompleting, complete } = useCompletionGrace();
  const nav = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const tasks = useTasksStore((s) => s.tasks);
  const tasksLoaded = useTasksStore((s) => s.loaded);
  const toggle = useTasksStore((s) => s.toggle);
  const logOccurrence = useTasksStore((s) => s.logOccurrence);
  const clearOccurrence = useTasksStore((s) => s.clearOccurrence);
  const untickDay = useTasksStore((s) => s.untickDay);
  const reschedule = useTasksStore((s) => s.reschedule);
  const reorder = useTasksStore((s) => s.reorder);
  const completeMany = useTasksStore((s) => s.completeMany);
  const rescheduleMany = useTasksStore((s) => s.rescheduleMany);
  const planFor = useTasksStore((s) => s.planFor);
  const setSomeday = useTasksStore((s) => s.setSomeday);
  const lists = useTaskLists();
  // Subscribe to the calendar day so due/overdue grouping recomputes at midnight
  // rollover (buildSections reads today internally; this re-renders it fresh).
  const today = useToday();

  // View / sort / category persist across visits (settings store); search is
  // deliberately transient — a stale query on return would just hide tasks.
  const taskPrefs = useSettingsStore((s) => s.taskPrefs);
  const setTaskPrefs = useSettingsStore((s) => s.setTaskPrefs);
  const view = taskPrefs.view as TaskView;
  const category = taskPrefs.category as CategoryFilter;
  const sort = taskPrefs.sort;
  const activeTag = taskPrefs.tag;
  const setView = (v: TaskView) => setTaskPrefs({ view: v });
  const setCategory = (c: CategoryFilter) => setTaskPrefs({ category: c });
  const setSort = (s: TaskSortKey) => setTaskPrefs({ sort: s });
  const setTag = (t?: string) => setTaskPrefs({ tag: t });
  const allTags = useTasksStore(selectAllTags);
  const savedFilters = useSettingsStore((s) => s.savedTaskFilters);
  const addSavedFilter = useSettingsStore((s) => s.addSavedTaskFilter);
  const removeSavedFilter = useSettingsStore((s) => s.removeSavedTaskFilter);
  const [search, setSearch] = useState('');
  const [composer, setComposer] = useState<{
    open: boolean;
    task: Task | null;
    /** An Upcoming row's day: the occurrence "only this one" means. */
    occurrenceDate?: ISODateString;
    /** A capture line's draft, for its "More details". */
    initial?: NewTaskInput;
  }>({
    open: false,
    task: null,
  });
  const [rescheduleTask, setRescheduleTask] = useState<Task | null>(null);
  const [skipOccurrence, setSkipOccurrence] = useState<TaskOccurrence | null>(null);
  const [sortSheetOpen, setSortSheetOpen] = useState(false);
  const [actionItem, setActionItem] = useState<SectionItem | null>(null);
  const [saveSheetOpen, setSaveSheetOpen] = useState(false);
  const [filterName, setFilterName] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchRescheduleOpen, setBatchRescheduleOpen] = useState(false);
  const [slippingOpen, setSlippingOpen] = useState(false);
  // The ones that keep moving (0066), offered calmly rather than left redder.
  const slippingCount = useMemo(() => slippingTasks(tasks, today).length, [tasks, today]);
  // An Upcoming row's delete, held while it asks: skip that day, or the series?
  const [deleteOccurrence, setDeleteOccurrence] = useState<TaskOccurrence | null>(null);
  // On a desktop a task opens beside the list rather than over it.
  const { isDesktop } = useResponsive();
  // On a phone the search and the filters wait behind a button: always out,
  // they left two of the day's tasks on the screen. A desktop has the room.
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsShown = isDesktop || toolsOpen;
  function closeTools() {
    setToolsOpen(false);
    // Not left on behind a closed panel, where it would only look like tasks
    // had gone missing.
    setSearch('');
  }
  const [paneTask, setPaneTask] = useState<{ id: string; date?: ISODateString } | null>(null);
  const paneOpen = isDesktop && !!paneTask;
  // A repeat's day is open when that day is: the series alone lit every one of
  // its days in Upcoming.
  const isOpenInPane = (id: string, date?: ISODateString) =>
    paneOpen && paneTask?.id === id && (!date || paneTask.date === date);

  const filteredTasks = useMemo(
    () => (activeTag ? tasks.filter((t) => t.tags?.includes(activeTag)) : tasks),
    [tasks, activeTag],
  );
  const term = searchTerm(search);
  const searching = term.length > 0;
  const sections = useMemo(() => {
    // `today` is read here only to make it a genuine dependency: buildSections
    // reads the current day internally, so the grouping must recompute when the
    // day rolls over at midnight.
    void today;
    // A search is over everything: the tab, the list and the tag stand aside.
    return term
      ? searchSections(tasks, term, sort)
      : buildSections(filteredTasks, view, category, sort);
  }, [tasks, term, filteredTasks, view, category, sort, today]);
  const foundCount = useMemo(
    () => (searching ? sections.reduce((n, s) => n + s.data.length, 0) : 0),
    [searching, sections],
  );

  /**
   * Custom order renders one flat, draggable list instead of date sections —
   * dragging between "Overdue" and "Today" buckets would be meaningless, and
   * the manual index is a single global order. Recurring *occurrences* are
   * derived rows with no stable identity to persist, so only real tasks appear.
   */
  const manualMode = sort === 'manual' && !searching;
  const manualTasks = useMemo(() => {
    if (!manualMode) return [];
    return filteredTasks
      .filter((t) => !t.completed && (category === 'all' || t.category === category))
      .sort(makeComparator('manual'));
  }, [manualMode, filteredTasks, category]);

  const hasAny = manualMode ? manualTasks.length > 0 : sections.some((s) => s.data.length > 0);

  // Today's counts, the ones the tab badge and the Today card show. This said
  // "8 open" — every task not completed, next week's and every repeating task
  // included — beside a badge of 4 and a card's "2 of 6 done".
  const day = useMemo(() => bucketTasksForDay(tasks, today), [tasks, today]);
  const leftToday = day.open.length;
  const doneToday = day.done.length;

  // Multi-select
  // Offered only in the section views (manual drag owns the row gesture there).
  const inSelectMode = selectMode && !manualMode;
  const visibleTaskIds = useMemo(() => {
    const ids: string[] = [];
    for (const s of sections) {
      for (const item of s.data) if (!('task' in item)) ids.push(item.id);
    }
    return ids;
  }, [sections]);
  const allSelected =
    visibleTaskIds.length > 0 && visibleTaskIds.every((id) => selectedIds.has(id));

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function toggleSelectAll() {
    setSelectedIds(allSelected ? new Set() : new Set(visibleTaskIds));
  }
  function exitSelect() {
    setSelectMode(false);
    setSelectedIds(new Set());
  }
  // Batch actions happen at once and can be undone from the toast, like a
  // single delete on the Today card — no "This can't be undone" to answer first.
  async function batchComplete() {
    animateLayout();
    // Only the ones still open: one already done today would be un-ticked.
    const open = tasks
      .filter((t) => selectedIds.has(t.id) && !t.completed && !isTaskDoneOn(t))
      .map((t) => t.id);
    exitSelect();
    await changeTasksWithUndo(open, `Completed ${taskCount(open.length)}`, () =>
      completeMany(open),
    );
  }
  function batchDelete() {
    animateLayout();
    deleteTasksWithUndo(Array.from(selectedIds));
    exitSelect();
  }
  // A repeating task keeps its days: moving one by date carried its whole
  // series to the new weekday, and the days in between went unrecorded. Skip
  // its occurrence instead; only one-offs move.
  const selectedRepeating = tasks.filter(
    (t) => selectedIds.has(t.id) && isRecurring(t.recurrence),
  ).length;
  async function batchReschedule(dueDate: string | undefined, label: string) {
    animateLayout();
    const oneOffs = tasks
      .filter((t) => selectedIds.has(t.id) && !isRecurring(t.recurrence))
      .map((t) => t.id);
    setBatchRescheduleOpen(false);
    exitSelect();
    if (oneOffs.length === 0) return;
    await changeTasksWithUndo(
      oneOffs,
      dueDate
        ? `Moved ${taskCount(oneOffs.length)} to ${label}`
        : `Took the date off ${taskCount(oneOffs.length)}`,
      () => rescheduleMany(oneOffs, dueDate),
    );
  }

  function handleToggle(item: SectionItem) {
    animateLayout();
    // Defer the store mutation by a beat so the checkbox's check animation
    // plays before the row leaves its section (buildSections drops completed
    // tasks on the next render).
    if ('task' in item) {
      const id = item.task.id;
      // An occurrence row always re-completed, so a done occurrence could never
      // be unchecked. Tapping a completed one now clears it instead — and on
      // Today's done row, everything that made it done today, as the Today
      // card's un-tick does.
      if (item.log?.status === 'completed') {
        if (item.doneToday) void untickDay(id, today);
        else void clearOccurrence(id, item.date);
        return;
      }
      complete(id, () => void logOccurrence(id, item.date, 'completed'));
    } else {
      complete(item.id, () => void toggle(item.id));
    }
  }

  function handleOccurrenceSkip(occurrence: TaskOccurrence) {
    setSkipOccurrence(occurrence);
  }

  /**
   * Skip a recurring task shown as a whole row (Today / All / Overdue / manual
   * views, where recurring tasks aren't expanded into occurrences). Synthesises
   * the occurrence for its current due date so the same skip sheet — and the
   * same roll-forward logic — applies as in the Upcoming view.
   */
  function handleTaskSkip(task: Task) {
    const date = task.dueDate ?? today;
    setSkipOccurrence({ task, date, log: logForDate(task, date), key: `${task.id}-${date}` });
  }

  // Gone at once, back from the toast's Undo.
  function deleteTask(task: Task) {
    animateLayout();
    deleteTasksWithUndo([task.id]);
  }

  /**
   * A row from Upcoming is one day of a repeating task. Deleting from it used
   * to delete the whole series and its history; now it asks which was meant.
   */
  function deleteFromRow(item: SectionItem) {
    if ('task' in item) setDeleteOccurrence(item);
    else deleteTask(item);
  }

  async function resolveDeleteOccurrence(scope: RecurrenceScope) {
    const occurrence = deleteOccurrence;
    setDeleteOccurrence(null);
    if (!occurrence) return;
    const { task, date } = occurrence;
    if (scope === 'series') {
      deleteTask(task);
      return;
    }
    animateLayout();
    await changeTasksWithUndo([task.id], `Skipped “${task.title}” for ${dayInWords(date)}`, () =>
      logOccurrence(task.id, date, 'skipped'),
    );
  }

  // A row tap opens the task's page; it opened the edit form, so the page was
  // reachable only from ⋯ → Open. An Upcoming row brings its day along.
  // The keyboard and the mouse on a desktop (item 13)
  // A cursor in the list, moved with j / k and acted on with a key; ⌘-click to
  // add a task to a selection, Shift-click for a range; drag a task onto a day.
  const isFocused = useIsFocused();
  const [cursor, setCursor] = useState<string | null>(null);
  const cursorIndex = useRef(0);
  const anchor = useRef<string | null>(null);
  const searchRef = useRef<TextInput>(null);
  const captureRef = useRef<TextInput>(null);
  const keyOf = (item: SectionItem) => ('task' in item ? item.key : item.id);
  const flatItems = useMemo<SectionItem[]>(
    () => (manualMode ? manualTasks : sections.flatMap((s) => s.data)),
    [manualMode, manualTasks, sections],
  );
  // A task that leaves the list — done, moved — passes the cursor to the next.
  useEffect(() => {
    if (!cursor) return;
    const at = flatItems.findIndex((i) => keyOf(i) === cursor);
    if (at >= 0) {
      cursorIndex.current = at;
      return;
    }
    const next = flatItems[Math.min(cursorIndex.current, flatItems.length - 1)];
    setCursor(next ? keyOf(next) : null);
  }, [flatItems, cursor]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !cursor || typeof document === 'undefined') return;
    document.getElementById(rowIdOf(cursor))?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  const sheetOpen =
    composer.open ||
    !!rescheduleTask ||
    !!skipOccurrence ||
    sortSheetOpen ||
    !!actionItem ||
    saveSheetOpen ||
    batchRescheduleOpen ||
    slippingOpen ||
    !!deleteOccurrence;
  const onKeyAction = useRef<(action: TaskKeyAction, target: HTMLElement | null) => void>(() => {});
  onKeyAction.current = (action, target) => {
    if (action === 'search') {
      // Opened by the key, the field takes the cursor as it appears.
      if (!toolsShown) return setToolsOpen(true);
      return searchRef.current?.focus();
    }
    if (action === 'capture') return captureRef.current?.focus();
    if (action === 'escape') {
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return target.blur();
      }
      if (inSelectMode) return exitSelect();
      if (paneTask) return setPaneTask(null);
      return setCursor(null);
    }
    const at = cursor ? flatItems.findIndex((i) => keyOf(i) === cursor) : -1;
    if (action === 'next' || action === 'prev') {
      if (flatItems.length === 0) return;
      const from = at >= 0 ? at : action === 'next' ? -1 : flatItems.length;
      const to = Math.max(0, Math.min(flatItems.length - 1, from + (action === 'next' ? 1 : -1)));
      return setCursor(keyOf(flatItems[to]!));
    }
    const item = at >= 0 ? flatItems[at] : undefined;
    if (!item) return;
    if (action === 'done') handleToggle(item);
    else if (action === 'edit') onActionEdit(item);
    else if (action === 'open') onActionOpen(item);
    else if (action === 'planToday') onActionPlanToday(item);
    else if (action === 'reschedule') onActionReschedule(item);
    else if (action === 'delete') onActionDelete(item);
    else if (action === 'skip' && ('task' in item || isRecurring(item.recurrence))) {
      onActionSkip(item);
    }
  };
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !isFocused || sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        !!target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      const action = taskKeyAction({
        key: e.key,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        inField,
      });
      if (!action) return;
      e.preventDefault();
      onKeyAction.current(action, target);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFocused, sheetOpen]);

  /** A row clicked: ⌘ or Ctrl adds it to a selection, Shift takes the range
   *  from the last one; otherwise it opens — or, selecting, is ticked. */
  function onRowPress(item: Task, e?: GestureResponderEvent) {
    const mods = e?.nativeEvent as unknown as
      { shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean } | undefined;
    if (Platform.OS === 'web' && !manualMode && (mods?.metaKey || mods?.ctrlKey)) {
      setSelectMode(true);
      toggleSelect(item.id);
      anchor.current = item.id;
      return;
    }
    if (Platform.OS === 'web' && !manualMode && mods?.shiftKey) {
      const from = anchor.current ?? (cursor && visibleTaskIds.includes(cursor) ? cursor : item.id);
      const range = rangeBetween(visibleTaskIds, from, item.id);
      setSelectMode(true);
      setSelectedIds((prev) => new Set([...prev, ...range]));
      anchor.current = item.id;
      return;
    }
    if (inSelectMode) {
      toggleSelect(item.id);
      anchor.current = item.id;
      return;
    }
    if (isDesktop) setCursor(item.id);
    openTask(item);
  }

  /** The day a section stands for, to drop a task on: Today's, or Upcoming's. */
  function dropDayOf(sectionKey: string): ISODateString | undefined {
    if (sectionKey === 'today') return today;
    return /^\d{4}-\d{2}-\d{2}$/.test(sectionKey) ? sectionKey : undefined;
  }
  /** A task dropped on a day is planned for it; its deadline stays (0065). */
  function planDropped(id: string, date: ISODateString) {
    const task = tasks.find((t) => t.id === id);
    if (!task || isRecurring(task.recurrence) || task.completed) return;
    if (task.plannedOn === date || (task.dueDate === date && !task.plannedOn)) return;
    animateLayout();
    void changeTasksWithUndo([id], `Planned “${task.title}” for ${dayInWords(date)}`, () =>
      planFor([id], date),
    );
  }

  // What a row does, behind one ref that never changes: each row is memoised,
  // and a fresh set of callbacks every render — a cursor move, a task opened —
  // used to re-render every row in the list.
  const rowActions = useRef<RowActions>(null!);
  rowActions.current = {
    toggle: handleToggle,
    press: (item, e) => {
      if (!('task' in item)) return onRowPress(item, e);
      // An Upcoming day of a repeat: the cursor comes along, so one row is lit.
      if (isDesktop) setCursor(item.key);
      openTask(item.task, item.date);
    },
    edit: onActionEdit,
    remove: deleteFromRow,
    reschedule: onActionReschedule,
    skip: onActionSkip,
    more: setActionItem,
  };

  function openTask(task: Task, date?: ISODateString) {
    if (isDesktop) setPaneTask({ id: task.id, date });
    else nav.navigate('TaskDetail', { taskId: task.id, date });
  }

  // Actions-menu (⋯) callbacks — reuse the same handlers the swipe actions do,
  // resolving each SectionItem to its underlying task.
  function onActionOpen(item: SectionItem) {
    if ('task' in item) openTask(item.task, item.date);
    else openTask(item);
  }
  function onActionEdit(item: SectionItem) {
    if ('task' in item) setComposer({ open: true, task: item.task, occurrenceDate: item.date });
    else setComposer({ open: true, task: item });
  }
  function onActionDelete(item: SectionItem) {
    deleteFromRow(item);
  }
  function onActionReschedule(item: SectionItem) {
    if (!('task' in item)) setRescheduleTask(item);
  }
  // A plan, and Someday, are a tap away and a tap back (0065).
  function onActionPlanToday(item: SectionItem) {
    if ('task' in item) return;
    const planned = isPlannedOn(item, today);
    void changeTasksWithUndo(
      [item.id],
      planned ? `Took “${item.title}” off today` : `Planned “${item.title}” for today`,
      () => planFor([item.id], planned ? undefined : today),
    );
  }
  function onActionSomeday(item: SectionItem) {
    if ('task' in item) return;
    const parked = !!item.someday;
    void changeTasksWithUndo(
      [item.id],
      parked ? `Brought back “${item.title}”` : `Moved “${item.title}” to Someday`,
      () => setSomeday([item.id], !parked),
    );
  }
  function onActionSkip(item: SectionItem) {
    if ('task' in item) handleOccurrenceSkip(item);
    else handleTaskSkip(item);
  }

  function onPickReschedule(dueDate?: string) {
    if (!rescheduleTask) return;
    animateLayout();
    const { id, title } = rescheduleTask;
    void changeTasksWithUndo(
      [id],
      dueDate ? `Moved “${title}” to ${dayInWords(dueDate)}` : `Took the date off “${title}”`,
      () => reschedule(id, dueDate),
    );
  }

  // NB: this used to be an `Alert.alert` action sheet, which react-native-web
  // renders as a bare `window.alert` with no buttons — making sort unreachable
  // on web, our primary deploy target. A sheet works on every platform.
  function openSort() {
    setSortSheetOpen(true);
  }

  const currentSortLabel = SORT_OPTIONS.find((o) => o.id === sort)?.label ?? 'Sort';

  // Saved filters
  // Only offer "Save view" once the filters differ from the plain default.
  const isNonDefaultFilter =
    view !== 'today' || category !== 'all' || sort !== 'due' || !!activeTag;

  function filterMatches(f: SavedTaskFilter): boolean {
    return (
      f.view === view &&
      f.category === category &&
      f.sort === sort &&
      (f.tag ?? undefined) === (activeTag ?? undefined)
    );
  }
  function applyFilter(f: SavedTaskFilter) {
    animateLayout();
    setTaskPrefs({ view: f.view, category: f.category, sort: f.sort, tag: f.tag });
  }
  function categoryLabel(id: string): string {
    if (id === 'all') return '';
    return lists.find((l) => l.id === id)?.label ?? id;
  }
  function autoFilterName(): string {
    const parts: string[] = [];
    if (view !== 'today')
      parts.push(view === 'upcoming' ? 'Upcoming' : view === 'completed' ? 'Done' : 'All');
    const cl = categoryLabel(category);
    if (cl) parts.push(cl);
    if (activeTag) parts.push(`#${activeTag}`);
    return parts.join(' · ') || 'My view';
  }
  function openSaveSheet() {
    setFilterName(autoFilterName());
    setSaveSheetOpen(true);
  }
  function saveFilter() {
    const name = filterName.trim();
    if (!name) return;
    addSavedFilter({ id: createId('filter'), name, view, category, sort, tag: activeTag });
    setSaveSheetOpen(false);
  }

  const list = (
    <Screen scroll>
      {/* Selection bar — replaces the normal header/controls while selecting */}
      {inSelectMode && (
        <View style={styles.header}>
          <Pressable
            onPress={exitSelect}
            hitSlop={8}
            style={[styles.iconBtn, { borderColor: theme.colors.border }]}
            accessibilityRole="button"
            accessibilityLabel="Cancel selection"
          >
            <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
          </Pressable>
          <View style={{ flex: 1, marginLeft: spacing.md }}>
            <Text variant="title">{selectedIds.size} selected</Text>
          </View>
          <Pressable onPress={toggleSelectAll} hitSlop={8} accessibilityRole="button">
            <Text variant="bodyStrong" color="accentDeep">
              {allSelected ? 'Clear' : 'Select all'}
            </Text>
          </Pressable>
        </View>
      )}

      {inSelectMode && (
        <View style={styles.batchBar}>
          <BatchAction
            icon="checkmark-circle-outline"
            label="Complete"
            tone={theme.colors.success}
            disabled={selectedIds.size === 0}
            onPress={batchComplete}
          />
          <BatchAction
            icon="time-outline"
            label="Reschedule"
            tone={theme.colors.info}
            disabled={selectedIds.size === 0}
            onPress={() => setBatchRescheduleOpen(true)}
          />
          <BatchAction
            icon="trash-outline"
            label="Delete"
            tone={theme.colors.danger}
            disabled={selectedIds.size === 0}
            onPress={batchDelete}
          />
        </View>
      )}

      {!inSelectMode && (
        <>
          {/* Header */}
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text variant="title">Tasks</Text>
              {/* Short enough to stay on one line beside four buttons at 375px. */}
              <Text variant="body" color="textMuted">
                {doneToday === 0
                  ? leftToday === 0
                    ? 'Nothing due today'
                    : `${leftToday} left today`
                  : `${leftToday === 0 ? 'Nothing' : leftToday} left · ${doneToday} done`}
              </Text>
            </View>
            <View style={styles.headerActions}>
              {!manualMode && visibleTaskIds.length > 0 && (
                <Pressable
                  onPress={() => setSelectMode(true)}
                  style={[styles.iconBtn, { borderColor: theme.colors.border }]}
                  accessibilityRole="button"
                  accessibilityLabel="Select tasks"
                >
                  <Ionicons
                    name="checkmark-done-outline"
                    size={20}
                    color={theme.colors.textSecondary}
                  />
                </Pressable>
              )}
              <Pressable
                onPress={() => nav.navigate('Tabs', { screen: 'Timeline' })}
                style={[styles.iconBtn, { borderColor: theme.colors.border }]}
                accessibilityRole="button"
                accessibilityLabel="Open the day plan"
              >
                <Ionicons name="today-outline" size={20} color={theme.colors.textSecondary} />
              </Pressable>
              <Pressable
                onPress={() => nav.navigate('TaskHistory')}
                style={[styles.iconBtn, { borderColor: theme.colors.border }]}
                accessibilityRole="button"
                accessibilityLabel="Task history"
              >
                {/* Not a second calendar beside the day plan's. */}
                <Ionicons name="journal-outline" size={20} color={theme.colors.textSecondary} />
              </Pressable>
              <Pressable
                onPress={() => setComposer({ open: true, task: null })}
                style={[styles.addBtn, { backgroundColor: theme.colors.primary }]}
                accessibilityRole="button"
                accessibilityLabel="Add task"
              >
                <Ionicons name="add" size={24} color={theme.colors.onPrimary} />
              </Pressable>
            </View>
          </View>

          {/* Capture first: one line, read as it's typed. The + opens the full
              form for anything a line can't say. */}
          <View style={styles.captureWrap}>
            <QuickCapture
              inputRef={captureRef}
              onMore={(draft) => setComposer({ open: true, task: null, initial: draft })}
            />
          </View>

          {toolsShown && (
            <View style={styles.searchRow}>
              <View style={styles.grow}>
                {/* A magnifier, so it doesn't read as a second capture field
                    under the first. */}
                <Input
                  ref={searchRef}
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Search all your tasks"
                  icon="search-outline"
                  accessibilityLabel="Search all your tasks"
                  autoFocus={!isDesktop}
                  // Here, not in the page's keys: a field keeps its own to
                  // itself, so Escape never reached them.
                  onKeyPress={(e) => {
                    if (e.nativeEvent.key !== 'Escape') return;
                    setSearch('');
                    searchRef.current?.blur();
                  }}
                />
              </View>
              {!isDesktop && (
                <Pressable
                  onPress={closeTools}
                  style={[styles.toolsBtn, { borderColor: theme.colors.border }]}
                  accessibilityRole="button"
                  accessibilityLabel="Close search and filters"
                >
                  <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
                </Pressable>
              )}
            </View>
          )}

          {searching && foundCount > 0 && (
            <Text variant="caption" color="textMuted" accessibilityLiveRegion="polite">
              {foundCount} found in all your lists, done ones too
            </Text>
          )}

          {!searching && (
            <View style={styles.viewRow}>
              <View style={styles.grow}>
                <SegmentedControl<TaskView>
                  value={view}
                  onChange={setView}
                  segments={[
                    { value: 'today', label: 'Today' },
                    { value: 'upcoming', label: 'Upcoming' },
                    { value: 'all', label: 'All' },
                    { value: 'completed', label: 'Done' },
                  ]}
                />
              </View>
              {!toolsShown && (
                <Pressable
                  onPress={() => setToolsOpen(true)}
                  style={[styles.toolsBtn, { borderColor: theme.colors.border }]}
                  accessibilityRole="button"
                  accessibilityLabel="Search and filter"
                >
                  <Ionicons name="search-outline" size={20} color={theme.colors.textSecondary} />
                </Pressable>
              )}
            </View>
          )}

          {/* A list or a tag still chosen, said when its chips are out of
              sight: it lasts between visits, and looked like missing tasks. */}
          {!searching && !toolsShown && (category !== 'all' || !!activeTag) && (
            <View style={styles.filterNote}>
              <Text variant="caption" color="textMuted" style={styles.grow} numberOfLines={1}>
                Showing only{' '}
                {[categoryLabel(category), activeTag && `#${activeTag}`]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              <Pressable
                onPress={() => setTaskPrefs({ category: 'all', tag: undefined })}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Show every list"
              >
                <Text variant="caption" color="accentDeep">
                  Show all
                </Text>
              </Pressable>
            </View>
          )}

          {!searching && toolsShown && (
            <>
              {/* Category filter + sort */}
              {/* Wrapped chips keep the sort at the top, beside their first line. */}
              <View style={[styles.controls, hasMouse && styles.controlsWrapped]}>
                <View style={styles.filterScrollWrap}>
                  <ChipStrip>
                    <Chip
                      label="All"
                      selected={category === 'all'}
                      onPress={() => setCategory('all')}
                    />
                    {/* Your lists, in their order (item 12); archived ones aren't
                    offered, unless it's the one chosen. */}
                    {lists
                      .filter((l) => !l.archived || l.id === category)
                      .map((l) => (
                        <Chip
                          key={l.id}
                          label={l.label}
                          icon={l.icon as keyof typeof Ionicons.glyphMap}
                          tone={l.color}
                          selected={category === l.id}
                          onPress={() => setCategory(l.id as TaskCategory)}
                        />
                      ))}
                    <Chip label="Lists" icon="list-outline" onPress={() => nav.navigate('Lists')} />
                  </ChipStrip>
                </View>
                <Pressable
                  onPress={openSort}
                  accessibilityRole="button"
                  accessibilityLabel={`Sort: ${currentSortLabel}`}
                  style={[
                    styles.sortBtn,
                    { borderColor: theme.colors.border, backgroundColor: theme.colors.background },
                  ]}
                >
                  <Ionicons
                    name="swap-vertical-outline"
                    size={15}
                    color={theme.colors.textSecondary}
                  />
                  <Text variant="caption" color="textSecondary" style={{ fontWeight: '600' }}>
                    {currentSortLabel}
                  </Text>
                </Pressable>
              </View>

              {/* Tag filter — only shown once the user has any tags */}
              {allTags.length > 0 && (
                <View style={styles.tagRow}>
                  <ChipStrip>
                    <Chip
                      label="All tags"
                      selected={!activeTag}
                      onPress={() => setTag(undefined)}
                    />
                    {allTags.map((t) => (
                      <Chip
                        key={t}
                        label={`#${t}`}
                        selected={activeTag === t}
                        onPress={() => setTag(activeTag === t ? undefined : t)}
                      />
                    ))}
                  </ChipStrip>
                </View>
              )}

              {/* Saved views — recall a named filter in one tap, or save the current one */}
              {(savedFilters.length > 0 || isNonDefaultFilter) && (
                <View style={styles.tagRow}>
                  <ChipStrip>
                    {savedFilters.map((f) => (
                      <View key={f.id} style={styles.savedChipWrap}>
                        <Chip
                          label={f.name}
                          icon="bookmark-outline"
                          selected={filterMatches(f)}
                          onPress={() => applyFilter(f)}
                        />
                        <Pressable
                          onPress={() => removeSavedFilter(f.id)}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel={`Delete saved view ${f.name}`}
                          style={[
                            styles.removeBtn,
                            { backgroundColor: theme.colors.backgroundDim },
                          ]}
                        >
                          <Ionicons name="close" size={10} color={theme.colors.textMuted} />
                        </Pressable>
                      </View>
                    ))}
                    {isNonDefaultFilter && (
                      <Chip label="Save view" icon="add-outline" onPress={openSaveSheet} />
                    )}
                  </ChipStrip>
                </View>
              )}
            </>
          )}
        </>
      )}

      {/* A list chosen: its own page, with its sections (item 12). */}
      {!inSelectMode && !searching && toolsShown && category !== 'all' && (
        <Pressable
          onPress={() => nav.navigate('TaskList', { listId: category })}
          accessibilityRole="button"
          accessibilityLabel={`Open the list ${categoryLabel(category)}`}
          style={({ pressed }) => [
            styles.planRow,
            { borderColor: theme.colors.border },
            pressed && { opacity: theme.interaction.pressedOpacity },
          ]}
        >
          <Ionicons name="list-outline" size={16} color={theme.colors.textSecondary} />
          <Text variant="bodyStrong" color="textSecondary">
            Open {categoryLabel(category)}
          </Text>
          <Text variant="caption" color="textMuted" style={{ flex: 1 }} numberOfLines={1}>
            its page, with its sections
          </Text>
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textFaint} />
        </Pressable>
      )}

      {/* Sections */}
      {/* Distinguish "still loading" from "genuinely empty": both used to render
          the empty state, so a cold start briefly told the user they had no
          tasks before their tasks appeared. */}
      {!tasksLoaded ? (
        <SkeletonList count={4} />
      ) : !hasAny && searching ? (
        <EmptyState
          icon="search-outline"
          title={`No task matches “${search.trim()}”`}
          message="That’s every list and every day, done tasks included."
          actionLabel="Clear search"
          onAction={() => setSearch('')}
        />
      ) : !hasAny ? (
        <EmptyState
          icon={view === 'today' ? 'cafe-outline' : 'calendar-outline'}
          title="A clear slate"
          message={
            category === 'all'
              ? 'Nothing here yet. Capture what’s on your mind: small steps, gently.'
              : 'No tasks in this category for this view.'
          }
          actionLabel="Add a task"
          onAction={() => setComposer({ open: true, task: null })}
        />
      ) : manualMode ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text variant="label" color="textMuted">
              Custom order
            </Text>
            <Text variant="label" color="textMuted">
              Drag to rearrange
            </Text>
          </View>
          <Card padding={4} style={styles.listCard}>
            <DraggableList
              items={manualTasks}
              keyExtractor={(t) => t.id}
              onReorder={(orderedIds) => {
                animateLayout();
                void reorder(orderedIds);
              }}
              renderItem={(task) => (
                <TaskRow
                  task={task}
                  onToggle={() => handleToggle(task)}
                  pendingComplete={isCompleting(task.id)}
                  selected={isOpenInPane(task.id)}
                  onPress={() => openTask(task)}
                  onEdit={() => setComposer({ open: true, task })}
                  onDelete={() => deleteTask(task)}
                  onReschedule={() => setRescheduleTask(task)}
                  onSkip={isRecurring(task.recurrence) ? () => handleTaskSkip(task) : undefined}
                  onMore={() => setActionItem(task)}
                />
              )}
            />
          </Card>
        </View>
      ) : (
        sections.map((section) => (
          <View key={section.key} style={styles.section}>
            {/* A day's heading takes a task dragged onto it (item 13): it's
                planned for that day, its deadline left alone. */}
            <WebDropZone
              enabled={isDesktop && !!dropDayOf(section.key)}
              onDrop={(id) => planDropped(id, dropDayOf(section.key)!)}
              style={styles.sectionHeader}
              activeStyle={[styles.dropActive, { backgroundColor: theme.colors.accentSoft }]}
            >
              <Text
                variant="label"
                color={section.accent ? SECTION_TONE[section.accent] : 'textMuted'}
              >
                {section.title}
              </Text>
              {section.subtitle && (
                <Text variant="label" color="textMuted">
                  {section.subtitle}
                  {/* The time on today's plate, with today's list rather than
                      in the header, where it wrapped at 375px. */}
                  {view === 'today' &&
                  !searching &&
                  section.key === 'today' &&
                  minutesIn(section.data, today) > 0
                    ? ` · ~${formatDuration(minutesIn(section.data, today))}`
                    : ''}
                </Text>
              )}
            </WebDropZone>

            {section.data.length === 0 ? (
              <Text variant="caption" color="textMuted" style={styles.emptyDay}>
                {section.key === 'today' ? 'Nothing left for today' : 'Nothing planned'}
              </Text>
            ) : (
              <Card padding={4} style={styles.listCard}>
                {section.data.map((item, i) => {
                  const key = keyOf(item);
                  const id = 'task' in item ? item.task.id : item.id;
                  return (
                    <SectionRow
                      key={key}
                      item={item}
                      first={i === 0}
                      actions={rowActions}
                      pending={isCompleting(id)}
                      selectable={inSelectMode && !('task' in item)}
                      selected={
                        inSelectMode && !('task' in item)
                          ? selectedIds.has(id)
                          : isOpenInPane(id, 'task' in item ? item.date : undefined) ||
                            cursor === key
                      }
                      draggable={
                        isDesktop &&
                        !inSelectMode &&
                        !('task' in item) &&
                        !isRecurring(item.recurrence)
                      }
                    />
                  );
                })}
              </Card>
            )}
          </View>
        ))
      )}

      {/* Under the list, not over it: the day's tasks come first. */}
      {!inSelectMode && !searching && (view === 'today' || view === 'all') && slippingCount > 0 && (
        <Pressable
          onPress={() => setSlippingOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`${slippingCount} ${slippingCount === 1 ? 'task keeps' : 'tasks keep'} moving`}
          accessibilityHint="Plan, park or let go of the tasks that keep moving"
          style={({ pressed }) => [
            styles.planRow,
            { borderColor: theme.colors.border },
            pressed && { opacity: theme.interaction.pressedOpacity },
          ]}
        >
          <Ionicons name="swap-horizontal-outline" size={16} color={theme.colors.textSecondary} />
          <Text variant="bodyStrong" color="textSecondary">
            {slippingCount} {slippingCount === 1 ? 'keeps' : 'keep'} moving
          </Text>
          <Text variant="caption" color="textMuted" style={{ flex: 1 }} numberOfLines={1}>
            plan, park or let go
          </Text>
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textFaint} />
        </Pressable>
      )}

      {/* The weekly review, from here any day (item 11); Today offers it on the
          week's first. */}
      {!inSelectMode && !searching && tasksLoaded && (view === 'today' || view === 'all') && (
        <Pressable
          onPress={() => nav.navigate('WeeklyReview')}
          accessibilityRole="button"
          accessibilityLabel="Weekly review"
          style={({ pressed }) => [
            styles.reviewLink,
            pressed && { opacity: theme.interaction.pressedOpacity },
          ]}
        >
          <Ionicons name="calendar-clear-outline" size={15} color={theme.colors.textMuted} />
          <Text variant="caption" color="textMuted">
            Weekly review
          </Text>
          <Ionicons name="chevron-forward" size={14} color={theme.colors.textFaint} />
        </Pressable>
      )}
      {/* The keys, said once, on a desktop (item 13). */}
      {isDesktop && !inSelectMode && tasksLoaded && (
        <Text variant="caption" color="textMuted" center style={styles.keysHint}>
          Keys: {TASK_KEYS_HINT}
        </Text>
      )}

      <SheetOrModal visible={sortSheetOpen} onClose={() => setSortSheetOpen(false)} title="Sort by">
        <View style={styles.sortSheet}>
          {SORT_OPTIONS.map((o) => {
            const selected = o.id === sort;
            return (
              <Pressable
                key={o.id}
                onPress={() => {
                  setSort(o.id);
                  setSortSheetOpen(false);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                aria-pressed={selected}
                accessibilityLabel={o.label}
                style={({ pressed }) => [
                  styles.sortRow,
                  { borderColor: selected ? theme.colors.accent : theme.colors.border },
                  pressed && { opacity: theme.interaction.pressedOpacity },
                ]}
              >
                <Text variant="bodyStrong" color={selected ? 'accentDeep' : 'text'}>
                  {o.label}
                </Text>
                {selected && (
                  <Ionicons name="checkmark" size={18} color={theme.colors.accentDeep} />
                )}
              </Pressable>
            );
          })}
        </View>
      </SheetOrModal>

      <TaskComposer
        visible={composer.open}
        task={composer.task}
        occurrenceDate={composer.occurrenceDate}
        initial={composer.initial}
        onClose={() => setComposer({ open: false, task: null })}
      />
      <RescheduleSheet
        task={rescheduleTask}
        onClose={() => setRescheduleTask(null)}
        onPick={onPickReschedule}
      />
      <TaskSkipSheet task={skipOccurrence} onClose={() => setSkipOccurrence(null)} />
      <RecurrenceScopeSheet
        date={deleteOccurrence?.date ?? null}
        title={deleteOccurrence ? `Delete “${deleteOccurrence.task.title}”` : undefined}
        occurrenceVerb="Skip"
        occurrenceSubtitle="Just this one. The rest of the series stays as it is"
        seriesTitle="Delete the whole series"
        seriesSubtitle="Every occurrence and its history. Undo is in the toast."
        onClose={() => setDeleteOccurrence(null)}
        onPick={(scope) => void resolveDeleteOccurrence(scope)}
      />
      <TaskActionsSheet
        item={actionItem}
        onClose={() => setActionItem(null)}
        onOpen={onActionOpen}
        onEdit={onActionEdit}
        onDelete={onActionDelete}
        onReschedule={onActionReschedule}
        onSkip={onActionSkip}
        onPlanToday={onActionPlanToday}
        onSomeday={onActionSomeday}
      />
      <SlippingSheet visible={slippingOpen} onClose={() => setSlippingOpen(false)} />

      <SheetOrModal
        visible={saveSheetOpen}
        onClose={() => setSaveSheetOpen(false)}
        title="Save this view"
        footer={<Button label="Save view" onPress={saveFilter} />}
      >
        <View style={styles.saveSheet}>
          <Text variant="caption" color="textMuted">
            Name this filter so you can jump back to it in one tap.
          </Text>
          <Input
            accessibilityLabel="View name"
            value={filterName}
            onChangeText={setFilterName}
            placeholder="e.g. Work · this week"
            autoFocus
            returnKeyType="done"
            onSubmitEditing={saveFilter}
          />
        </View>
      </SheetOrModal>

      <SheetOrModal
        visible={batchRescheduleOpen}
        onClose={() => setBatchRescheduleOpen(false)}
        title={`Reschedule ${selectedIds.size} ${selectedIds.size === 1 ? 'task' : 'tasks'}`}
      >
        <View style={styles.sortSheet}>
          {selectedRepeating > 0 && (
            <Text variant="caption" color="textMuted">
              {selectedRepeating === 1
                ? 'The repeating task keeps its days. Skip its occurrence instead.'
                : `The ${selectedRepeating} repeating tasks keep their days. Skip their occurrences instead.`}
            </Text>
          )}
          {[
            { key: 'today', label: 'Today', value: todayISO() as string | undefined },
            { key: 'tomorrow', label: 'Tomorrow', value: addDays(todayISO(), 1) },
            { key: 'nextweek', label: 'Next week', value: addDays(todayISO(), 7) },
            { key: 'clear', label: 'Remove date', value: undefined },
          ].map((o) => (
            <Pressable
              key={o.key}
              onPress={() => void batchReschedule(o.value, o.label.toLowerCase())}
              accessibilityRole="button"
              accessibilityLabel={o.label}
              style={({ pressed }) => [
                styles.sortRow,
                { borderColor: theme.colors.border },
                pressed && { opacity: theme.interaction.pressedOpacity },
              ]}
            >
              <Text variant="bodyStrong">{o.label}</Text>
            </Pressable>
          ))}
        </View>
      </SheetOrModal>
    </Screen>
  );

  // One tree whether or not the pane is open, so opening a task doesn't remount
  // the list and lose its scroll.
  return (
    <View style={styles.split}>
      <View style={styles.splitList}>{list}</View>
      {paneOpen && paneTask && (
        <View
          style={[
            styles.pane,
            { borderLeftColor: theme.colors.border, backgroundColor: theme.colors.surface },
          ]}
        >
          <ScrollView
            contentContainerStyle={styles.paneContent}
            showsVerticalScrollIndicator={false}
          >
            <TaskPage
              // A fresh page per task: its sheets and edit form don't carry over.
              key={`${paneTask.id}-${paneTask.date ?? ''}`}
              taskId={paneTask.id}
              date={paneTask.date}
              closeKind="close"
              onClose={() => setPaneTask(null)}
            />
          </ScrollView>
        </View>
      )}
    </View>
  );
}

/** What a row in a section can do, each given the row's item. */
interface RowActions {
  toggle: (item: SectionItem) => void;
  press: (item: SectionItem, e?: GestureResponderEvent) => void;
  edit: (item: SectionItem) => void;
  remove: (item: SectionItem) => void;
  reschedule: (item: SectionItem) => void;
  skip: (item: SectionItem) => void;
  more: (item: SectionItem) => void;
}

/**
 * One row of a section: a task, or one day of a repeating one. Memoised, with
 * callbacks that only change with the item, so it re-renders when it changes —
 * not whenever the list does.
 */
const SectionRow = memo(function SectionRow({
  item,
  first,
  actions,
  pending,
  selectable,
  selected,
  draggable,
}: {
  item: SectionItem;
  first: boolean;
  actions: React.RefObject<RowActions>;
  pending: boolean;
  selectable: boolean;
  selected: boolean;
  draggable: boolean;
}) {
  const on = useMemo(() => {
    const a = () => actions.current!;
    return {
      toggle: () => a().toggle(item),
      press: (e?: GestureResponderEvent) => a().press(item, e),
      edit: () => a().edit(item),
      remove: () => a().remove(item),
      reschedule: () => a().reschedule(item),
      skip: () => a().skip(item),
      more: () => a().more(item),
    };
  }, [actions, item]);

  if ('task' in item) {
    return (
      <View>
        {!first && <Divider />}
        <TaskRow
          task={item.task}
          occurrenceDate={item.date}
          occurrenceLog={item.log}
          onToggle={on.toggle}
          pendingComplete={pending}
          selected={selected}
          rowId={rowIdOf(item.key)}
          onPress={on.press}
          onEdit={on.edit}
          onDelete={on.remove}
          onSkip={on.skip}
          onMore={on.more}
        />
      </View>
    );
  }
  return (
    <WebDraggable id={item.id} enabled={draggable}>
      {!first && <Divider />}
      <TaskRow
        task={item}
        onToggle={on.toggle}
        pendingComplete={pending}
        rowId={rowIdOf(item.id)}
        onPress={on.press}
        onEdit={on.edit}
        onDelete={on.remove}
        onReschedule={on.reschedule}
        onSkip={isRecurring(item.recurrence) ? on.skip : undefined}
        onMore={on.more}
        selectable={selectable}
        selected={selected}
        onToggleSelect={on.press}
      />
    </WebDraggable>
  );
});

/**
 * A row of chips: scrolled sideways with a finger, wrapped onto more lines
 * under a mouse. A wheel scrolls up and down, so on a laptop the chips past the
 * edge — the later lists, Lists itself — were out of reach.
 */
function ChipStrip({ children }: { children: React.ReactNode }) {
  if (hasMouse) return <View style={[styles.filterRow, styles.filterWrap]}>{children}</View>;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.filterRow}
    >
      {children}
    </ScrollView>
  );
}

function BatchAction({
  icon,
  label,
  tone,
  disabled,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  tone: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      aria-disabled={disabled}
      style={({ pressed }) => [
        styles.batchAction,
        { borderColor: theme.colors.border, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
      ]}
    >
      <Ionicons name={icon} size={18} color={tone} />
      <Text variant="caption" style={{ color: tone, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  split: { flex: 1, flexDirection: 'row' },
  keysHint: { marginBottom: spacing.lg },
  dropActive: { borderRadius: radius.sm },
  reviewLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.lg,
    marginTop: spacing.sm,
  },
  splitList: { flex: 1, minWidth: 0 },
  pane: { width: 420, borderLeftWidth: StyleSheet.hairlineWidth },
  paneContent: { paddingHorizontal: spacing['2xl'], paddingBottom: spacing['2xl'] },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    marginBottom: spacing.lg,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing['sm+'] },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  addBtn: {
    width: 46,
    height: 46,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: { flex: 1, minWidth: 0 },
  viewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing['sm+'],
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  toolsBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  filterNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginLeft: spacing.xs,
  },
  captureWrap: { marginBottom: spacing.md },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingVertical: spacing['sm+'],
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    marginBottom: spacing.sm,
  },
  controlsWrapped: { alignItems: 'flex-start' },
  tagRow: { marginTop: spacing.sm },
  batchBar: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  batchAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing['xs+'],
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  savedChipWrap: { position: 'relative' },
  removeBtn: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 16,
    height: 16,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveSheet: { paddingHorizontal: spacing.xl, paddingBottom: spacing.md, gap: spacing.md },
  filterScrollWrap: { flex: 1, minWidth: 0 },
  filterRow: { gap: spacing.sm, paddingRight: spacing.sm },
  filterWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  section: { marginTop: spacing.lg, gap: spacing.sm },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginLeft: spacing.xs,
  },
  sortSheet: { gap: spacing.sm, paddingBottom: spacing.md },
  sortRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing['md+'],
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 44,
  },
  listCard: { paddingHorizontal: spacing.sm, overflow: 'hidden' },
  emptyDay: { marginLeft: spacing.xs, paddingVertical: spacing['xs+'] },
});

/** The element id a row is found by, for the cursor to scroll to it. */
function rowIdOf(key: string): string {
  return `task-row-${key}`;
}
