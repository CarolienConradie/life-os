# Tasks audit

Phase 1 of [`tasks.md`](./tasks.md). Nothing in the code was changed to write
this. Evidence is `file:line` against `main` at `66e67d2`, plus:

- a walk of the demo on Monday 19 October 2026, around 13:00, at 375px (dark,
  then light) and 1280px (light, then dark);
- a throwaway Jest probe run from outside the repo with the clock pinned to
  Monday 19 October 2026 at 10:00, to confirm the bugs below against the real
  store, selectors and reminder planner.

**Bugs** are ordered by how often they mislead you. **Improvements** are ranked
by _how much it changes your day_ × _effort_, with a design, the data-model
change and the migration for each. The next free migration number today is
`0065`; take it again at the moment of writing, in case another session has.

---

## Where it stands — 20 October 2026

Items 1–3 shipped in `fcf35ba`, item 4 in `318ded6`, neither needing a
migration. Item 5 shipped after **migration 0065** was applied to production
(20 Oct). Items 6 and 7 need no migration; item 8 shipped after **0066** was applied
(21 Oct), item 9 after **0067** (21 Oct), and item 10 after **0068** (21 Oct). Items 11 and 13 need no migration; item 12 shipped after **0069** (21 Oct), and item 14 after **0070** (21 Oct) — every item of the audit is done. `npm run verify` is green at 2,005 tests, the whole
suite also passes in Los Angeles and Auckland time, and `npm run test:db`
replays every migration twice on a local stack and passes all 256 pgTAP tests.
Checked in the demo at 375px (dark and light) and 1280px (light and dark).

**Item 14, saved views on the account (migration 0070, applied 21 Oct):**

- **A view saved on the laptop is on the phone.** Saved Tasks-tab views (a
  view, a sort, a list, a tag — never a search) move from the device to the
  account (`profiles.task_views`), as reminder preferences did (0058): saving
  or removing one stamps the time and sends the set up; at sign-in the newer
  copy wins.
- **A device's first sync merges:** views saved on it before this, and the
  account's, kept together by id, and the account gets any it lacked — so two
  devices that each had views lose neither (`mergeRemoteTaskViews`).
- **Data:** `task_views jsonb` on `profiles`, null or an object
  `{views, updatedAt}` (`0070_profile_task_views.sql`). Named on a profile write
  only when views are sent, so a client from before keeps syncing its profile;
  saving a view needs the column, so the migration goes first.

**Item 13, desktop power (no migration):**

- **Keys on the Tasks tab** (`taskKeys.ts`): j / k (or the arrows) move a
  cursor through the list — the row lit, scrolled into view — and x done,
  e edit, Enter open, t plan for today, s skip, r reschedule (the sheet, with
  its date picker), Delete or ⌫ delete with undo, / search, n the capture bar,
  Escape out of a field, out of a selection, closes the pane, then drops the
  cursor. A key with ⌘, Ctrl or Alt is left alone, and typing in a field is
  typing; nothing fires while a sheet is open or another screen is on top. A
  ticked task passes the cursor to the next. The keys are said once at the foot
  of the list, on a desktop.
- **Selection:** ⌘-click (Ctrl-click) a row to start or add to a selection;
  Shift-click takes the range from the last one (`rangeBetween`).
- **Dragging:** drag a one-off onto a day's heading — Upcoming's days, or
  Today — and it's planned for that day, its deadline left alone, with Undo
  (`WebDraggable`, `WebDropZone`). Checked by dispatching the drag in the
  browser; a real mouse drag on a row is still worth a try, since the row's
  swipe gestures listen too.
- **Not done:** dragging from the list onto the Plan tab's grid. They're
  different screens; it needs the list and the grid side by side, which no
  layout has yet.

**Item 12, lists — option A, your choice (migration 0069, applied 21 Oct):**

- **A task's category is its list.** The eight built-ins are starter lists you
  can rename, recolour, reorder and archive — kept on your account as an entry
  with the built-in's own id in `profiles.custom_categories`, beside your own
  lists, which are the custom categories you already had (`taskLists`,
  `useTaskLists`). Nothing moves in the data: membership is the column it was.
- **One reading of a list everywhere:** the row, the task page, Up next, the
  Plan tab's blocks, Task History, the form, capture's and the palette's
  `#list` — so a rename shows at once. An archived list is off the chips, the
  sidebar and the form; its tasks are kept and still say it.
- **Sections:** a list can have headings, in order (`CustomCategory.sections`),
  and a task sits under one (`Task.section`). Renaming a section takes its tasks
  along; removing one clears it from them.
- **A list's page** (`TaskListScreen`): what's open, under its sections, with a
  capture line that files into the list ("Add to Day job"); what's done, folded
  away; Edit (`ListEditSheet`): name, colour, sections, archive — and delete for
  your own, its tasks keeping it, with Undo. Rows there leave the list's name
  off.
- **Lists** (`ListsScreen`): every list in its order with what's open in it,
  moved up or down; New list; the archived, folded away.
- **Where:** the Tasks tab's chips are your lists in their order, then a
  "Lists" chip; choosing one adds "Open Day job — its page, with its sections".
  The form's "Category" is now "List", with the list's sections under it. On a
  desktop the sidebar has a LISTS section (the first six, then "All lists"); its
  sections now scroll between search and profile, so the profile stays put.
- **Data:** `section text` on `tasks` (`0069_task_section.sql`), named on a
  write only when a task has one. The list changes need no migration — they
  ride in `profiles.custom_categories`. An older client sees a changed built-in
  as its default name, plus a custom entry of the same name for a moment until
  it updates.
- **Not in the demo:** sample lists would be written into the device's own
  settings, and could reach a real account later.

**Item 11, a guided weekly review (no migration):**

- **Five short steps** (`WeeklyReviewScreen`), one screen each, with a progress
  bar and Back:
  1. **Overdue, one at a time**, oldest first: Do today · Reschedule… · Someday
     · Delete for a one-off; Done · Skip it for a repeat still owing a day; and
     Leave it. Each through the toast's Undo.
  2. **Slipping** (item 8), asked as its sheet asks (`ReviewList`, now shared).
  3. **The week ahead:** each of the seven days — its tasks and their time, and
     its free time, by the Plan tab's own reckoning (`utils/dayLoad.ts`, which
     the Plan tab now uses too) — with a load bar, and "1h more than fits" when
     it doesn't. Tap a day to plan it.
  4. **Anytime and Someday swept:** what has no day — a plan gone by too — and
     what's parked: Today · Someday · Keep · Let go, each with its Undo.
  5. **What got done:** "4 things done this week" and the list. No score,
     streak or comparison.
- Each step reads its tasks as it opens, so one settled earlier isn't asked
  about again. **Finish** records `lastWeeklyReviewAt` (`markWeeklyReviewed`,
  which existed with nothing to review).
- **Where it's offered:** a quiet card on Today on the day your week starts
  ("A new week" · Review · Not this week — put off until the week ends,
  `putOffWeeklyReview`), gone once reviewed; a "Weekly review" link at the foot
  of the Tasks tab's Today and All lists, any day; and the palette.

**Item 10, reminders, more (migration 0068, applied 21 Oct):**

- **A part of the day reminds at its start** — morning 8:00, afternoon 14:00,
  evening 18:00. It never reminded: "Morning" had no moment to fire at.
- **A lead time, and more than one:** at the time, 5, 15, 30 minutes or an hour
  before — any of them — and the day before at a time you choose (18:00 to
  start). In the form as chips in place of the one switch (`ReminderPicker`);
  it says when it needs a date or a time first.
- **Snooze:** a task opened from its reminder offers "Remind me again: In 1
  hour · Tonight, 7:00 PM · Tomorrow, 8:00 AM" (tonight only while it's more
  than an hour off). One tap, then "I'll remind you tonight at 7:00 PM", with
  the toast's Undo. The page's About lists the reminders and a snooze still to
  come.
- **The plan** (`taskReminderPlan`) fires each reminder for each occurrence of
  the week, and a snooze once; "at the time" keeps the id it always had, so
  nothing already planned is sent twice. The day before says "Tomorrow at
  10:00 AM."
- **Data:** `Task.reminders` — `{kind: before, minutes} | {kind: dayBefore, at}
| {kind: once, at}` — in `reminders jsonb` on `tasks`, null or an array
  (`0068_task_reminders.sql`). "At the time" alone stays just
  `reminder_enabled`, so such a task syncs before 0068 and an older client reads
  it as it always did; `reminder_enabled` turned off on an older client still
  silences the rest. Saving more needs the migration, so it goes first.
- **Demo:** "Review project proposal" reminds 15 minutes before and at 9:00.

**Item 9, repeats with real rules, sharing the habits engine (migration 0067, applied 21 Oct):**

- **One rule** (`Task.recurrenceRule`): every N days, weeks, months or years;
  on chosen weekdays; on a date, the last day, the 2nd Tuesday or the last
  Friday; counted from when it's done ("every!"); ending never, on a date, or
  after N times.
- **One engine** (`utils/schedule.ts`). The habits' day matching — every N days
  from an anchor, a day of the month clamped to a short month, the nth or last
  weekday — moved there, and habits and tasks both call it (habits' 189 tests
  unchanged). Every walk of a task's repeat goes through it: completing,
  skipping, the roll-forward, Upcoming, the Plan tab, reminders.
- **Old tasks unchanged:** a task with no rule reads its preset as one, from
  its due date as the presets always did — tested step for step against the
  old walker for every preset (`schedule.test.ts`).
- **Anchored to the rule:** a rule keeps its own start, so the grid stays where
  it was set; it starts on its first actual day ("every 2 months on the 2nd
  Tuesday" counts from that one).
- **"Every!"** counts the next one from the day it's done, with nothing marked
  missed in between; the log still files the occurrence under its own date.
- **An end:** a repeat that has run its N times, or reached its last day, is
  done — off the lists, in Done. Un-ticking its last one opens it again.
- **The form:** Once, Daily, Weekdays, Weekly, Monthly, Yearly, and Custom…
  for the rest (`RepeatBuilder`): Every [− 3 +] days / weeks / months / years;
  the weekdays; where in the month, read off the due date ("The 21st", "The 3rd
  Wednesday", "The last day"); counted on a schedule or from when it's done;
  ends never, on a date, or after a number of times. The rule is said back
  under it: "3 days after it's done · 10 times". A preset task whose repeat
  isn't touched saves exactly as before, with no rule written.
- **Words everywhere:** rows, the page, Task History and the capture chips say
  the rule — "Every 3 days", "Monthly on the 2nd Tuesday", "Monthly on the last
  day", "2 weeks after it's done", "· until 1 Dec", "· 10 times".
- **The parser** reads "every 3 days", "every other day", "every 2 months",
  "every 2nd tue", "the last friday of the month", "last day of the month",
  "every! 2 weeks" — each a chip you can undo. A bare "last friday" isn't one.
  "Every 3 days" used to stay in the title.
- **Data:** `recurrence_rule jsonb` on `tasks`, null or an object
  (`0067_task_recurrence_rule.sql`); `recurrence` keeps the nearest preset
  (every 3 days reads as daily on an older client, the last day as monthly on
  the 31st). Named on a write only when a task has a rule or an edit sets one,
  so a task without one syncs before 0067. Saving a rule isn't safe before it,
  so the migration goes first.
- **Demo:** "Pay the rent", monthly on the last day.

**Item 8, moves kept, and Slipping (migration 0066, applied 21 Oct):**

- **Every move is kept** (`Task.moves`, `movesAfter`): a one-off's due date or
  plan going from one day to another, or taken off — a reschedule, a batch
  reschedule, a date changed in the form, a plan carried to another day, a
  drag on the Plan tab. Recorded in one place, the store's `update` (and the
  batch path), so no screen can forget. Not a move: a first date, parking in
  Someday, a done task's dates, a repeat rolling forward. Undo takes the move
  back off.
- **Shown:** "Moved 4× · first due 2 Oct" on the row once it's moved three
  times; on the task page, a "Moved" section — each move, newest first ("Due
  20 Oct → 22 Oct · today").
- **Slipping** (`SlippingSheet`): moved three times or more, or overdue for
  over a week — open one-offs, not parked, not already planned for today. A
  calm line on the Tasks tab's Today and All views, "1 keeps moving · plan,
  park or let go", opens it. Each row: Today, Someday, or delete; it stays
  listed saying what was chosen, with its own Undo (the toast sits behind a
  sheet).
- **A built-in view, read as a sheet:** a fifth segment didn't fit at 375px,
  and lists (item 12) will decide how views live. It can move there.
- **Analytics (a proposal only):** task latency could measure from the first
  due date (`moves[0].from`), so a reschedule stops making a task look punctual.
  Not changed.
- **Data:** `moves jsonb` on `tasks`, null or an array
  (`0066_task_moves.sql`). Named on a write only when a task has moves or an
  edit sets them, so a task never moved syncs against a database before 0066 —
  tested (`taskMovesMapper.test.ts`). Recording one isn't safe before it, so
  the migration goes first. `npm run test:db` replays it (twice) and passes.
- **Demo:** "Book dentist appointment" moved four times since it was first due.

**Item 7, checklist steps — and a fairer streak (no migration):**

- **Your answer:** steps can come back. The design answers each guess at what
  went wrong the first time.
- **Ticked where you are:** a row with steps shows "1/3"; tap it and the steps
  open out under the row, to tick there (`TaskSteps`). On the page they're a
  section of their own, with "Add a step…" and, on each, "make it a task of its
  own". The form renames, removes and adds them (`StepsEditor`).
- **A repeat's steps start fresh each time:** `TaskStep { id, title, doneOn? }`,
  and a repeat's step is done only for the occurrence it was ticked for
  (`isStepDone`, `stepDay`). The page says which one: "1 of 3 · today".
- **No auto-finish:** with every step done, the row and the page offer "All
  steps done · Finish the task" and leave it to you. The first version
  finished a one-off on its own.
- **A step becomes a task** with the parent's category, and a one-off parent's
  plan; Undo puts it back as a step.
- **Data:** `Task.steps` in the `steps` JSONB column that was always there —
  read again by the mapper, written only when a task has steps or an edit
  changes them. Production had no old-format steps left (0 of 383 rows).
- **Demo:** "Prepare weekly meal plan" (1 of 3 ticked this week) and "Research
  weekend hiking trails" (1 of 2) have steps.
- **The flame streak, kept and made fair** — your call (`taskStreak`). A day
  with something done adds to it; a day something due was let pass with
  nothing done ends it; a day with nothing due, or only skips, does neither.
  It used to break on any day without a tick. Beside it, "10 of 11 days · last
  30": of the days that asked for something, how many had something done. A
  line under the card says what doesn't break it. The month's counts now stack
  beside the streak; in a row they ran out of the card at 375px.

**Item 6, a real task page (no migration):**

- **A row tap opens the page** — the Tasks tab, the Today card and Up next;
  the Plan tab, the palette and a reminder already did. It opened the edit
  form, so the page was reachable only from ⋯ → Open. Edit is a button on the
  page, and still the row's swipe and ⋯.
- **Beside the list on a desktop:** from 1024px the Tasks tab opens the page in
  a pane on the right, with the open row highlighted; ✕ closes it. The list
  keeps its place when it opens or closes. On the phone it's its own screen.
- **On the page** (`TaskPage`): the notes, with http(s) links you can open
  (`linkParts`); the facts in words (`aboutLines`) — added, due or "next one",
  "2d overdue", planned (or "planned Monday — not done yet"), Someday, the
  repeat, the reminder, the estimate, tags, when a one-off was done.
- **Actions, each with undo:** the one button (still saying what a tap does —
  and now with a toast, since a tick that moves a repeat on changes the
  button); Skip (repeats); Reschedule, Plan for today / Take it off today, Move
  to Someday / Bring back (one-offs); Edit; Delete, which leaves the page. A
  done one-off offers only the way back, Edit and Delete.
- **Plan for today** isn't offered on a task already due by today — it's on
  today's list anyway — on the page or in the ⋯ menu (`offersPlanToday`),
  matching what Plan today suggests.
- **A repeat's recent days** (`occurrenceHistory`): the last twelve, newest
  first — Done, "Done 2 days late", "Skipped · No time · “note”", Passed — and a
  count: "9 of 12 done · 2 skipped · 1 passed". Never a score. Days decided
  ahead aren't history yet.
- **Opened from an Upcoming row,** the page carries that day: Skip and the
  form's "only this one" mean it.
- **Not yet:** steps (item 7) and the moves (item 8) belong on this page and
  come with those items.

**Item 5, a plan for today and Someday, apart from due dates (migration 0065, applied 20 Oct):**

- **A plan is not a deadline.** `plannedOn` puts a one-off on a day's list —
  Today, the Today card, Up next, the Plan tab, the badge, the summary — through
  the one rule they all read (`isTaskOpenOn` / `isPlannedOn`). Its due date
  stays as it was, and a plan that passes undone isn't overdue: it's offered
  again. An overdue task planned today stays in Overdue.
- **Plan today** (`PlanDaySheet`, on the Tasks tab's Today view and under the
  Today card): what's on today's plan, what was planned before and not done,
  what's due in the next three days, recent undated captures, and Someday
  (`planSuggestions`). A tap plans it for today; another takes it off. Rows
  stay put while you tap.
- **Someday:** parked — no due date, no plan, off Today and Anytime, its own
  section under All. Planning it or giving it a date brings it back. From the
  ⋯ menu ("Move to Someday" / "Bring back from Someday", with undo) and the
  form's Due row.
- **The ⋯ menu** also has "Plan for today" / "Take it off today", with undo.
- **Rows** say "Planned today" (or the day) beside the deadline, which then
  reads "Due in 5d"; and "Someday".
- **This evening:** the Today view gives the evening part of the day its own
  section.
- **The Plan tab:** a planned task is on its planned day; placing a one-off on
  a day it isn't due plans it there — an overdue task given a time today stays
  overdue, rather than having its deadline moved.
- **Reminders:** a one-off with a reminder fires once, on its planned day while
  that's ahead, else on its due date; the summary lists a planned task on its
  day; Someday tasks are never reminded.
- **Data:** `planned_on date` and `someday boolean not null default false` on
  `tasks` (`0065_task_planned_and_someday.sql`). Named on a write only when set
  or cleared, so a task neither planned nor parked syncs against a database
  before 0065 — tested (`taskPlanMapper.test.ts`). Setting one isn't safe before
  it, so the migration goes first.
- **One-offs only:** a repeat is on its own days. Planning one occurrence of a
  repeat on another day (`TaskOverride.plannedOn`) is left for later.
- **Demo:** "Frame the holiday photos" planned today with no date, "Reply to
  the school email" planned yesterday and not done, "Pay the electricity bill"
  this evening, "Learn to bake sourdough" in Someday.

**Item 4, capture in three seconds on the phone (no migration):**

- **A capture bar** at the top of Today — where the app opens, so capture is a
  tap from opening it — and at the top of the Tasks tab (`QuickCapture`). Type,
  Enter (or the arrow), and the keyboard stays up for the next one. A line
  under it says where the last one went: "Added “submit monthly report” ·
  Friday", or "· Anytime".
- **Live chips** under the line as it's read: "Friday · 9:00 AM · Work · High
  priority" (`captureChips`). Tap one and that reading is dropped, its words
  going back into the title. A repeat on chosen days carries its own start.
- **No date unless one is typed** — your answer: a captured thought lands in
  Anytime, not due today and red tomorrow. The palette does the same. The
  full form still opens on Today.
- **More details** opens the full form with what was read, its date or lack
  of one kept (`TaskComposer`'s `initial`).
- **The parser** (B9, `quickParse.ts`): days and months are whole words from
  a closed list, so "monthly", "friend", "fridge", "wedding", "money",
  "monitor", "sunscreen", "thumbnail", "marketing" stay words. Bare "sat" and
  "sun" count only with a lead-in ("on sat", "next sun") or written out. "on" or
  "by" before a date goes with it ("bins on Thursday" is "bins"). New: "every
  other Tue", "every Mon, Wed and Fri", "@evening", "tonight" as this evening.
  "every 3 days" stays in the title until repeats can say it (item 9). Every
  reading reports the words it took, and any can be turned off.
- **The palette's Create row** reads what it will make: "Create “bins” ·
  Thursday · Every 2 weeks · Home".
- **Search** on the Tasks tab has its magnifier, so it doesn't read as a second
  capture field.
- **Not in this slice:** a capture button on the Habits and Routines tabs, and
  an install-time shortcut — iOS doesn't offer web-app shortcuts.

**Item 1, one honest "today", and edits that land where you made them:**

- **A later occurrence never moves the series past one still owed** (B1).
  `logOccurrence` for a day after the current due date records that day and
  leaves the due date alone; the series steps over it when it gets there.
  Work done ahead counts as the day's doing only when nothing was owed that day
  (`owesOn` in `taskDay.ts`). The skip sheet's Clear is the store's
  `clearOccurrence`. Walked: skipping next Monday's meal plan left today's on
  Today, Up next, the badge and the Plan tray, and Upcoming shows "Skipped" on
  26 Oct itself.
- **One reading of today for every surface.** Up next reads `isTaskOpenOn`
  (B3); the Plan tab reads today from `bucketTasksForDay` — overdue tasks are in
  the tray, and a repeat ticked today stays as a done block, as a one-off does
  (B4). Other days read their schedule and log. Every block and tray item
  carries the occurrence it is (`occurrenceDate`).
- **Rows read as their occurrence does** (`occurrenceOnDay` / `taskAsOn` in
  `taskDay.ts`): the Tasks tab, the Today card, Up next and the Plan tab, so a
  day's override reads the same everywhere (B6).
- **Occurrence edits carry their date** (B5). The composer opens on the
  occurrence you tapped and asks about it by name ("Only Saturday"); it writes
  only what changed (`taskEditPatches`), so a series edit no longer copies one
  day's exception onto every day, and a date, repeat, tag or reminder change
  still reaches the series when "only this one" is picked. On the Plan tab an
  edit goes to the block's own occurrence, and a series edit changes time and
  length but never the date. Walked: Saturday's retitle stayed on Saturday; a
  length set for all from Saturday reached every day and left Saturday's title.
- **One count** (B8): the header reads "4 left · 2 done", the numbers of the
  badge and the Today card; its estimate is today's open list.
- **The Plan block opens on a tap**, on its resize strip too; only a drag
  resizes. The test browser can't drive these drags (nor the unchanged body
  drag), so resizing and retiming want a check on the phone.

**Item 2, task reminders that keep coming and open the task (B2):**

- **A week of dated reminders**, `task-<id>-<date>`, one per occurrence, at that
  occurrence's own time and with its own title (`taskReminderPlan`). Today's is
  left out once done or set aside, and a day decided ahead is left out too.
- **A tap opens the task:** `/?task=<id>`, read by `reminderLink` and
  `useReminderLinks` (and the service worker, unchanged, hands it to an open
  window).
- **The daily summary names what's due:** "3 tasks, 1 from earlier: Water the
  plants, Review project proposal and 1 more." Quiet on a day with nothing due,
  and today's goes once today's list is done (`taskDigestPlan`). It's now dated
  reminders too, not one repeating alarm.
- **Two switches:** "Today's tasks" (the summary, with its time) and "Task
  reminders" (`ReminderPrefs.taskReminders`, default on, inside
  `profiles.reminder_prefs` — no migration). Turning the summary off used to
  silence every task's own reminder. The demo has no account, so these show
  only once signed in; a render test holds them.

**Item 3, the small ones:**

- **One undo model** (`features/tasks/taskUndo.ts`): delete — a row, the
  composer, a batch — happens at once with Undo in the toast; batch complete,
  batch and single reschedule, and a skip are undoable too (`revert` in the
  store puts the day back). The "This can't be undone" dialogs are gone. Undo
  restores the stored task, never a row's occurrence view of it, which the
  Today card's delete could have written into the series.
- **Delete from an Upcoming row asks** "Skip Saturday" or "Delete the whole
  series" (B11).
- **Batch reschedule moves one-offs only**; repeating tasks keep their days and
  the sheet says so.
- **Task History has a way back** (B7), your week start, labelled day cells,
  "Done / Skipped / Passed" in words, the date written out, custom category
  names, each occurrence's own title, a skip's reason and note, and month
  counts that stop at today. The flame streak was left for question 4 — kept,
  and made fair, with item 7.
- **Roll-forward misses read "Passed"** in the quiet tone on History, Task
  History and the rows.
- **The task page's button says what it does** (B10): "Done today · Undo",
  "Mark complete", or "Mark tomorrow's done".
- **A reason on a skip:** the shared closed list, optional, never preselected;
  the note starts empty for each occurrence (`TaskLogEntry.reason`, JSONB).
- **Reschedule** has "Pick a date…", and the Today card's ⋯ Reschedule opens it
  rather than the whole form; ⋯ Open opens the task page.
- **Composer:** Enter adds; the reminder flag clears when the time isn't exact
  (and a row says "Reminder" only for one that can fire); removing a custom
  category is undoable and says how many tasks keep it.
- **Upcoming** shows a daily or weekday repeat once, plus any day that differs;
  occurrence rows say how they repeat, and a chosen-days repeat says its days
  ("Mon, Wed, Fri").
- **Accessibility:** named swipe actions, rows and sort control; a distinct
  History icon in the header.
- **Palette:** any open task by name, Go to Plan, Go to Analytics.
- **Up next** names custom categories. **The undo toast** stays inside the
  screen on a phone (long messages ran off both edges).
- **Demo:** an undated task, tags and an estimate, a Mon/Wed/Fri repeat, next
  week's meal plan edited, and a reason on today's skip.

**Not done, and why:** saved views on the account are item 14. The flame
streak waited on your answer, and came with item 7.

---

## Corrections to the prompt

- **Reminders do reach the phone for tasks.** Known gap 2 says nothing fires on
  the PWA. Since habits item 9 (migrations 0058/0060), the push plan carries the
  daily "Today's tasks" digest and a one-off at a task's due date + time
  (`reminderScheduler.ts:361-390`, sent by `send-reminders`). What's broken is
  narrower and worse: a _repeating_ task's push reminder is blocked for about
  two days after each one is sent (B2). Day parts never notify — confirmed
  (`reminderScheduler.ts:378`).
- **Every new task is due today.** "Today means due today" is sharper than the
  brief says: the composer defaults every new task to today
  (`TaskComposer.tsx:104`; its `defaultDueToday` prop is ignored), and so does
  the palette (`CommandPaletteHost.tsx:36`). A thought captured at 10pm is
  "1d overdue" in red the next morning. Nothing can be captured without a date
  unless you change it by hand.
- **Quick parse isn't just unreachable on the phone; it misreads ordinary
  words.** Any word starting with a weekday's three letters is taken as that
  weekday and removed from the title: "submit monthly report" → "submit
  report", due Monday (B9).
- **`tasks.steps` is dead, not just empty.** The mapper never reads it and the
  service never writes it (`mappers.ts:138-166`, `tasksService.ts:21-55`); the
  column is only kept by its database default. Bringing steps back needs no
  migration.
- **A weekly review is half-built.** `markWeeklyReviewed` and
  `lastWeeklyReviewAt` exist in settings (`settingsStore.ts:210`, `:489-492`)
  and nothing calls them. The demo seed's comment still says the history is
  there for "the weekly review" (`demoSeed.ts:160-167`).
- **The day plan isn't "today" either.** The brief lists the Plan tab among the
  surfaces that must agree on `isTaskOpenOn`; it uses a rule of its own
  (`dayTimeline.ts:65-71`) and so does Up next (`agenda.ts:124-134`). See B3, B4.
- **Category is display and a filter, nothing more.** Analytics and the research
  dataset never read it (see item 12). That makes the lists decision cheaper
  than the brief feared.
- **Task History and the Tasks tab treat streaks differently from the skip
  sheet.** The skip sheet says tasks deliberately have no streak
  (`TaskSkipSheet.tsx:26-31`); Task History leads with a flame "day streak"
  (`TaskHistoryScreen.tsx:108-122`).

---

## Bugs

### B1. Skipping or ticking a later occurrence hides today's, and every day before it

Reproduced. In Upcoming I skipped next Monday's "Prepare weekly meal plan" (it
was also due today). Today's occurrence vanished from the Tasks tab, the Today
card, Up next and the tab badge (5 → 4). It is in no section at all: not open,
not set aside, not done. Upcoming now starts the series on 2 November.

- `logOccurrence` always sets `dueDate` to the occurrence after the one logged
  (`tasksStore.ts:426-441`), even when that one is weeks past the occurrence
  still owed. Today and every day before the logged date are skipped over
  without a log entry, so they never existed.
- The probe shows the same for a daily task: skip Thursday on Monday →
  `dueDate` Friday; `bucketTasksForDay` returns `open: [], skipped: [], done: []`
  for today; Tuesday and Wednesday are gone from Upcoming.
- **Ticking ahead** does the same (`TasksScreen.tsx:220` → `logOccurrence`).
  Because `doneEntriesOn` counts an entry ahead of today as today's doing
  (`taskDay.ts:67-79`), today then reads as "done" for work that was never
  done today.
- **TaskSkipSheet's Clear** is a third roll-forward of its own. It ignores the
  month anchor and sets `dueDate` to the cleared date even when that is after
  the occurrence still owed (`TaskSkipSheet.tsx:55-75`). The store has
  `clearOccurrence` for exactly this (`tasksStore.ts:487-498`).

This breaks "completed ≠ skipped ≠ missed": days vanish with no record at all.

### B2. A repeating task's push reminder is blocked for two days after each send

- A task reminder's id carries no date: `task-<id>` (`reminderScheduler.ts:384`;
  probe: `task-task_… @ 2026-10-19T19:00Z`). Habits and routines put the date
  in theirs (`habit-<id>-<date>`, `routine-<id>-<date>`).
- `replace_push_plan` inserts with `on conflict (user_id, id) do nothing`, and
  a sent row is kept for two days before it's swept (`0058_push_reminders.sql`;
  unchanged in `0060_push_badge.sql:29-37`).
- So once tonight's 21:00 "Take pills" is sent, tomorrow's insert under the
  same id is silently dropped. It can only come back after the sent row is
  swept _and_ the plan is uploaded again. A daily task with a reminder is
  reminded every second or third day at best.
- A one-off rescheduled after its reminder fired is never reminded again: the
  new instant collides with the sent row for two days, by which time it has
  passed.
- Native isn't affected (it reschedules by id each time).

### B3. Up next disagrees with every other surface after a catch-up

`agenda.ts:124-134` has its own filter: any log entry actioned today removes
the task. Tick yesterday's daily task this morning and today's occurrence is
still owed. The Today card, the Tasks tab and the Plan tab show it (probe:
`isTaskOpenOn` true, Plan `unscheduled 1`); Up next doesn't (probe:
`agenda tasks 0`). `isTaskOpenOn` was written to say exactly this
(`taskDay.ts:153-175`); Up next never adopted it.

### B4. The Plan tab's "today" is a different set again

`dayTimeline.ts:65-71` asks "due exactly on this date, or does the repeat land
on it":

- An **overdue one-off**, and a weekly task whose grid doesn't land on today,
  are open today but absent from the Plan tab. Walked: "Water the plants" (5
  days overdue) is on Today and Up next, not on Plan. The only way to time-block
  it is to edit its due date first. (Undated tasks aren't "open today" by
  `isTaskOpenOn` — they're Anytime — so their absence is consistent. An earlier
  draft of this audit said otherwise.)
- **Ticked today:** a one-off stays as a struck-through block; a repeating
  task disappears, because its due date has rolled (probe).
- **A task block didn't open on a tap.** Found while fixing it: the resize
  handle is an invisible 16px strip across each block's bottom, more than half
  of a 30-minute (30px) block, and it took the tap and did nothing
  (`TimelineScreen.tsx:729-738`).

### B5. "This occurrence" edits land on the wrong date, and a series edit can drop days

Reproduced. In Upcoming I edited a later occurrence of "Language practice" and
the scope sheet offered **"Only tomorrow"**. The new title landed on tomorrow's
occurrence.

- The composer writes the override to `task.dueDate`, the series' _next_ due
  date, not the occurrence you opened (`TaskComposer.tsx:174`, `:436`). The
  Plan tab does the same (`TimelineScreen.tsx:178`): drag Thursday's block,
  pick "only this one", and today's moves.
- **"This and all future" from a future day on the Plan tab** writes
  `dueDate: <that day>` (`TimelineScreen.tsx:183-185`, `:205`, `:459-463`). The
  series jumps forward and the days in between vanish, as in B1.
- **Series edits from an occurrence row** are seeded with that occurrence's
  overridden values (`TasksScreen.tsx:650`, `DashboardScreen.tsx:711`).
  Choosing "all" then writes one day's exception into the whole series.

### B6. Today's override is ignored on the Tasks tab

The Tasks tab's open rows aren't read through `resolveOccurrence`
(`taskViews.ts:191-194`), while the Dashboard and Up next are
(`DashboardScreen.tsx:711`, `agenda.ts:132`). Probe: an occurrence moved to
"Gym (moved)" at 18:00 reads "Gym · 07:00" on the Tasks tab and "Gym (moved) ·
18:00" on Today. Per-task reminders read the series' time too
(`reminderScheduler.ts:379-380`).

### B7. Task History is a dead end on the phone

Walked at 375px: Tasks → the calendar icon → Task History. There's no back
button (`TaskHistoryScreen.tsx:101-105`, with `headerShown: false` for every
stack screen, `AppNavigator.tsx:63`), no tab bar, and the app doesn't change the
URL, so the browser has no history either. The only controls are the month
arrows and 31 unlabeled day cells. On the home-screen PWA there's no browser
back button, so the only way out is to close the app.

### B8. Three different counts of "open" on one screen

Walked: the Tasks header said **8 open**, the tab badge **4**, and the Today
card **2 of 6 done**, all at the same moment.

- The header counts every task that isn't `completed` (`TasksScreen.tsx:141`).
  That includes next week's tasks, and every repeating task forever, including
  one set aside or done today.
- The header's "~estimate" adds up every undated task as well as today's
  (`:144-149`).
- The badge and sidebar use `isTaskOpenOn` (`MainTabs.tsx:38`,
  `WebSidebar.tsx:102`); the Today card uses the buckets
  (`DashboardScreen.tsx:725-727`).

### B9. Quick parse eats ordinary words as weekdays

`quickParse.ts:241` matches any word that starts with a weekday's three
letters. Probe:

| Typed                          | Title                    | Due                       |
| ------------------------------ | ------------------------ | ------------------------- |
| submit monthly report          | submit report            | Mon 26 Oct                |
| call friend                    | call                     | Fri 23 Oct                |
| fix fridge door                | fix door                 | Fri 23 Oct                |
| wedding gift                   | gift                     | Wed 21 Oct                |
| pay money back                 | pay back                 | Mon 26 Oct                |
| buy sunscreen                  | buy                      | Sun 25 Oct                |
| thumbnail sketches             | sketches                 | Thu 22 Oct                |
| bins every 2 weeks on Thursday | bins on                  | Thu 22 Oct, every 2 weeks |
| pay rent last day of the month | pay rent last day of the | Mon 26 Oct ("month")      |
| water plants every other tue   | water plants every other | Tue 20 Oct, no repeat     |

Walked: ⌘K "submit monthly report" → **"submit report", due Monday 26 Oct**. The
palette shows the raw text, not what it will create
(`CommandPalette.tsx:99-106`), so you find out afterwards. Today this only
bites on desktop; a capture bar on the phone would hit it constantly.

### B10. The task page's button says the opposite of what it does

For a repeating task done today, `task.completed` is false, so the page offers
**Mark complete** (primary) (`TaskDetailScreen.tsx:118-124`). Tapping it
un-ticks today (`tasksStore.ts:352-355`). For one set aside today, it ticks
tomorrow's occurrence ahead.

### B11. Delete on an occurrence row deletes the whole series

In Upcoming, ⋯ → Delete on next Tuesday's "Language practice" removes the
repeating task and its whole history, after "Remove “Language practice”?"
(`TasksScreen.tsx:652`, `:241-251`). The Tasks tab, the composer and batch
delete are confirm-and-gone ("This can't be undone", `:184-196`,
`TaskComposer.tsx:116-130`). The Dashboard deletes with an undo toast
(`DashboardScreen.tsx:273-279`). Known gap 8, confirmed and wider.

### B12. Smaller

- **Capture is a form.** Enter in the composer's title does nothing (no
  `onSubmitEditing`, `TaskComposer.tsx:224-237`); the form is eleven fields
  deep at 375px, with Due below the fold (walked).
- **A reminder chip with no reminder.** Switch a time from 9:00 to "Morning"
  and `reminderEnabled` stays true (`TaskComposer.tsx:145`), so the row says
  "Reminder" (`TaskRow.tsx:297`) for a reminder that can't fire.
- **One switch for two things.** Settings calls the Tasks switch "A daily
  planning nudge" (`NotificationSettingsScreen.tsx:172-179`); it also turns
  off every per-task reminder (`reminderScheduler.ts:361`). The digest says
  "A quiet moment to plan what matters today" every day, including days with
  nothing due and days already finished (`:362-371`), and a tap opens Today,
  not the list.
- **Reschedule** has no "pick a date" (`RescheduleSheet.tsx:35-57`), isn't
  offered for repeating tasks at all (`TaskRow.tsx:119-121`,
  `TaskActionsSheet.tsx:56-65`), and on the Dashboard "Reschedule…" opens the
  whole edit form (`DashboardScreen.tsx:666`). Batch reschedule on a repeating
  task moves the series' weekday silently (`tasksStore.ts:637-664`).
- **Daily repeats flood Upcoming:** one row per day for 45 days (walked: 45
  "Language practice" rows between everything else).
- **Task History:** raw "completed / skipped", the selected day as
  "2026-10-17", "· Once" on one-offs, custom categories as their id
  (`TaskHistoryScreen.tsx:212`, `:223-226`, `:249-251`); the week starts on
  Sunday whatever your week-start setting says (`:18`, `:43-48`); a skip made
  _today_ for next Monday is already counted in October's "Skipped" (walked).
  Day cells aren't buttons and have no labels.
- **A custom category reads three ways:** its name on the Tasks tab, "Task" in
  Up next (`TodayAgenda.tsx:241-258`), its id in Task History and the CSV export
  (`historyExport.ts:186`). Removing one from the composer's × chip
  (`TaskComposer.tsx:282-290`) has no confirmation and orphans its tasks.
- **Accessibility:** swipe actions have no role or label
  (`TaskRow.tsx:393-409`); the sort control and every task row are unlabeled
  "generic" elements (walked, `TasksScreen.tsx:492-503`); the header's Plan and
  History buttons are two near-identical calendar icons.
- **Skip sheet:** the note you typed for one occurrence is still there when you
  open the sheet for another (`TaskSkipSheet.tsx:36` never resets). Skipping
  shows no undo toast, unlike habits and routines.
- **The palette** offers "Complete / Open" only for tasks due today, and can't
  find any other task by name (`CommandPaletteHost.tsx:49-73`). It has no "Go
  to Plan" and no "Go to Analytics".
- **Saved views live on one device** (`settingsStore.ts:612-613`): a view saved
  on the laptop doesn't exist on the phone.
- **Two places say a task is late, in two ways:** the alert bar's "They're
  still waiting for you." (`AlertBar.tsx:181-182`) and red "5d overdue" on the
  row. Neither knows whether it was rescheduled four times.

---

## Known gaps, verified

| #   | Gap                            | Verdict                                                                                                                                                                                                                                                                                                                                                    |
| --- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Quick add unreachable on phone | **Confirmed.** The palette renders nothing unless it's wide web (`CommandPalette.tsx:130`). Walked at 375px: the composer took the whole string "email Sam tomorrow 9am #work !high" as a title, Personal, due today. Plus B9 and no preview.                                                                                                              |
| 2   | No reminders on the web        | **Corrected** (see Corrections). Push works for tasks except B2. Confirmed: day parts never notify; one reminder per task at due date + time only; no lead time, second reminder or snooze; a tap opens Today.                                                                                                                                             |
| 3   | No subtasks                    | **Confirmed.** `1824658` (6 Aug) deleted `TaskStep`, `StepsEditor` and `toggleStep`, in a commit that also added the AlertBar and History screens; no reason recorded. **Question for you below.**                                                                                                                                                         |
| 4   | No lists, projects or sections | **Confirmed.** One `category` (`types/index.ts:122`), tags, one tag at a time as a filter, saved views on one device.                                                                                                                                                                                                                                      |
| 5   | No start date or Someday       | **Confirmed, and sharper:** new tasks default to due today, so "planned for today" and "due today" are the same field, and undated work shows as "Anytime" on the Today view.                                                                                                                                                                              |
| 6   | Recurrence is presets          | **Confirmed** (`recurrence.ts:21-65`). Also: the grid is walked from the current due date, so moving a weekly task's date moves its weekday for good; "Custom days" starts on whatever date you picked, even off its days. The habits engine already has every-N-days, day-of-month with month-end clamping, and nth / last weekday (`streak.ts:116-163`). |
| 7   | Task detail is thin            | **Confirmed** (walked): category, priority, "5d overdue", Weekly, and one button (B10). No history, notes, skip, reschedule, created or completed dates. A row tap opens the edit form instead (`TasksScreen.tsx:650`, `:666`); only ⋯ → Open, the Plan tab and the palette reach the page.                                                                |
| 8   | Delete is inconsistent         | **Confirmed**, plus series-delete from an occurrence row (B11).                                                                                                                                                                                                                                                                                            |
| 9   | Reschedules aren't recorded    | **Confirmed** (`tasksStore.ts:500-504`, `:637-664`). And the one task number Analytics shows, "how long a task waits past its due date", measures from the _last_ due date (`analytics/findings.ts:311-318`), so each reschedule makes a task look more punctual.                                                                                          |

---

## Benchmark

| Area       | Feature                                  | life-os | Evidence                                                                                                                                               |
| ---------- | ---------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Capture    | Global quick add                         | partial | ⌘K on wide web only (`CommandPalette.tsx:61-74`, `:130`); on the phone it's Tasks → + → an 11-field form                                               |
|            | Natural language: dates, times           | partial | Dates, times, "in N days", weekdays, "Aug 3" (`quickParse.ts:182-257`); B9 false positives                                                             |
|            | Natural language: recurrence             | partial | "every day / weekday / week / 2 weeks / month / year / <weekday>" (`:142-166`); no "every other", "every N", "last day"                                |
|            | Natural language: list, label, priority  | partial | `#category` or `#tag`, `!high` / `p1` (`:104-134`); no lists to name                                                                                   |
|            | Live preview of what was parsed          | missing | The palette shows the raw text (`CommandPalette.tsx:99-106`)                                                                                           |
|            | Keyboard stays up for rapid capture      | missing | Running a command closes the palette (`CommandPalette.tsx:154-156`)                                                                                    |
| Planning   | A "My Day" pick-list separate from dates | missing | Gap 5                                                                                                                                                  |
|            | Clears overnight, suggests               | missing | —                                                                                                                                                      |
|            | Today / This Evening                     | partial | Day parts exist on `dueTime` (`types/index.ts:28`), but the Today view groups by status only (`taskViews.ts:186-287`)                                  |
| Structure  | Lists / projects, areas                  | missing | One category (`types/index.ts:122`)                                                                                                                    |
|            | Sections or headings in a list           | missing | —                                                                                                                                                      |
|            | Checklist steps                          | missing | Removed in `1824658`                                                                                                                                   |
|            | Notes                                    | partial | Plain `description`, one faint line on the row, no links (`TaskRow.tsx:367-371`, `TaskDetailScreen.tsx:84-88`)                                         |
| Dates      | Start / "when" separate from deadline    | missing | Gap 5                                                                                                                                                  |
|            | Someday                                  | missing | —                                                                                                                                                      |
|            | Logbook                                  | have    | Done view by the day the work belonged to (`taskViews.ts:146-184`); Task History calendar                                                              |
|            | Reminder date/time separate from due     | missing | Reminder = due date + time (`reminderScheduler.ts:376-389`)                                                                                            |
| Recurrence | Every N units                            | partial | N = 2 weeks only (`recurrence.ts:32-33`)                                                                                                               |
|            | Monthly rules                            | partial | Day of month with an anchor (`recurrence.ts:56-81`); no nth weekday, no "last day"                                                                     |
|            | Repeat from completion                   | missing | —                                                                                                                                                      |
|            | End date / count                         | missing | —                                                                                                                                                      |
| Reminders  | Reliable on the phone                    | partial | Web push live (0058, 0060); B2 for repeats                                                                                                             |
|            | Relative ("1 hour before")               | missing | —                                                                                                                                                      |
|            | More than one per task                   | missing | One `reminderEnabled` boolean (`types/index.ts:129`)                                                                                                   |
|            | Snooze                                   | missing | —                                                                                                                                                      |
| Finding    | Smart lists                              | partial | Today / Upcoming / All / Done (`TasksScreen.tsx:445-454`); no Planned, Important, No date, Slipping                                                    |
|            | Filter queries                           | partial | One category + one tag + search (`TasksScreen.tsx:104-117`)                                                                                            |
|            | Saved filters                            | have    | View + category + sort + tag (`TasksScreen.tsx:287-330`); one device only                                                                              |
|            | Search across notes                      | have    | Title, description, tags (`TasksScreen.tsx:107-114`)                                                                                                   |
| Views      | Calendar / Upcoming week                 | partial | A 45-day list (`taskViews.ts:289-332`); the Plan tab is one day                                                                                        |
|            | Board view                               | missing | —                                                                                                                                                      |
|            | Logbook                                  | have    | As above                                                                                                                                               |
| Speed      | Keyboard shortcuts                       | partial | ⌘K only; no list keys                                                                                                                                  |
|            | Drag a task onto a day                   | partial | Onto a time on the Plan tab, only for tasks already on that day (`TimelineScreen.tsx:195-208`, B4)                                                     |
|            | Multi-select                             | have    | Complete, reschedule, delete (`TasksScreen.tsx:151-202`); not occurrence rows, no shift-click, no undo                                                 |
| Review     | Weekly review flow                       | missing | `markWeeklyReviewed` unused (`settingsStore.ts:489-492`)                                                                                               |
|            | Productivity trends, minus the guilt     | partial | Month counts and a flame streak (`TaskHistoryScreen.tsx:76-129`); Analytics' task latency, still gated at 11 of 15 in the demo (`findings.ts:311-351`) |
| Feel       | Satisfying completion                    | have    | Check animation with a grace beat, haptic and sound (`useCompletionGrace`, `tasksStore.ts:392`)                                                        |
|            | Nothing nags                             | partial | Red overdue, "still waiting for you", a digest on empty days, a flame streak                                                                           |
|            | An empty list feels like a reward        | partial | "A clear slate" / "Nothing left for today" (`TasksScreen.tsx:572`, `:634`), "Nothing due — a clear, open day" (`DashboardScreen.tsx:755`)              |

**What life-os has that the benchmark apps don't.** Done, skipped and missed
are kept per occurrence, and a late tick files under the day it belonged to,
not the day it was tapped. One occurrence can differ from its series without
splitting it. Tasks sit in one Up next queue and one day plan with routines and
habits. Analytics says only what it can stand behind, with its gate. None of
the improvements below trades these away.

---

## Where tasks disagree with habits and routines

Today, Up next, Plan, History and Analytics show all three. Where tasks read the
same day differently:

1. **"Missed" is written for you.** Rolling a repeating task forward writes
   `missed` for every occurrence it passes (`tasksStore.ts:146-170`), and
   History paints it red as "Missed" (`HistoryScreen.tsx:614-618`). For habits
   and routines, an untouched due day is an absence, and "missed" is only ever
   a decision you made. The same Tuesday reads as a failure in one row and as
   nothing in the next.
2. **Skips have no reason.** Habits and routines share the closed list (Ill,
   Travelling, No time, Forgot, Chose not to, Other,
   `constants/skipReasons.ts`) and Analytics counts it. Tasks take a free-text
   note (`TaskSkipSheet.tsx:105-113`) that can't be counted.
3. **Skips have no undo toast.** Habits and routines show one (with
   `DAY_UNDO_ICON`); tasks have a Clear button inside the sheet.
4. **Reminders after the fact.** Habits and routines leave today's reminder out
   once done or skipped. The task digest fires every day regardless (B12).
5. **Streaks.** Habits show a streak with an honest second number; routines
   have none on purpose. Task History shows a flame streak, which the skip
   sheet says tasks don't have.
6. **Counts.** "Today at a glance" counts tasks the way it counts habits: skips
   out of both halves (`useDailyOverview.ts:46-71`). The Tasks header doesn't
   (B8).
7. **What "today" holds.** Habits and routines each have one rule
   (`habitsForDay`, `routineDayState`) that every surface reads. Tasks have one
   rule (`taskDay.ts`) and two surfaces that don't use it (B3, B4).

---

## Reminders: how the shared system serves tasks

The design holds: one `reminderPlan`, which the native scheduler and
`pushPlan` both read; any signed-in device uploads the plan; preferences live on
the account. Tasks need fixes inside that design, not a new one:

1. **The date in the id** (`task-<id>-<date>`), the way habits and routines
   have it, so the server's "never send an id twice" rule stops eating the next
   occurrence (B2). Old `task-<id>` rows are harmless and sweep themselves.
2. **Every occurrence in the coming week, not only the next one**, so a daily
   reminder doesn't depend on someone opening the app to re-plan. Native keeps
   the nearest ones, as routines already do (`reminderScheduler.ts:490-499`).
3. **Read the occurrence** (`resolveOccurrence`) for its title and time (B6).
4. **A tap opens the task:** `/?task=<id>`, read by `reminderLink.ts` and
   `useReminderLinks` the way `?routine=` is.
5. **A digest worth reading:** "3 today, 1 overdue: Review project proposal,
   Water the plants…", left out on days with nothing due and once today is
   handled; and its own switch, separate from per-task reminders
   (`ReminderPrefs.taskReminders`, inside `profiles.reminder_prefs` jsonb, so no
   migration).
6. **Later (item 10):** day parts remind at the start of their part, a lead time,
   more than one reminder, and snooze. iOS web push shows no action buttons, so
   snooze has to be one tap inside the app ("in 1 hour / tonight / tomorrow"),
   not a button on the notification.

None of this needs a migration.

---

## Ranked list

Impact: how often it touches your day. Effort: S ≈ an hour or two, M ≈ a day,
L ≈ several days. The first three are the bugs above.

| Rank | What                                                                                            | Impact | Effort | Migration          |
| ---- | ----------------------------------------------------------------------------------------------- | ------ | ------ | ------------------ |
| 1    | One honest "today", and occurrence edits that land where you made them (B1, B3, B4, B5, B6, B8) | High   | M      | —                  |
| 2    | Task reminders that keep coming and open the task (B2)                                          | High   | S      | —                  |
| 3    | The small ones: one undo model, a way out of Task History, honest buttons (B7, B10, B11, B12)   | Medium | S–M    | — (reasons JSONB)  |
| 4    | Capture in three seconds on the phone, with a parser you can trust (gap 1, B9)                  | High   | M      | —                  |
| 5    | Plan for today and Someday, apart from due dates (gap 5)                                        | High   | M      | yes, two columns   |
| 6    | A real task page (gap 7)                                                                        | Medium | M      | —                  |
| 7    | Checklist steps (gap 3) — after your answer below                                               | Medium | M      | — (`steps` exists) |
| 8    | Moves recorded, and a Slipping view (gap 9)                                                     | Medium | S–M    | yes, one JSONB     |
| 9    | Recurrence with real rules, sharing the habits engine (gap 6)                                   | Medium | L      | yes, one JSONB     |
| 10   | Reminders, more: lead time, more than one, day parts, snooze                                    | Medium | M      | yes, one JSONB     |
| 11   | A guided weekly review                                                                          | Medium | M      | —                  |
| 12   | Lists: categories become lists, with sections (gap 4) — your call                               | Medium | L      | yes, one column    |
| 13   | Desktop power: list keys, shift-click, drag onto days                                           | Low    | M      | —                  |
| 14   | Saved views on the account                                                                      | Low    | S      | yes, one column    |

### 1. One honest "today", and occurrence edits that land where you made them

- **A later occurrence never moves the series past an earlier one** (B1).
  `logOccurrence` for a date after the occurrence still owed writes its entry
  and leaves `dueDate` alone. `advanceToPending` already steps over dates in
  the log, so when the series reaches a day decided in advance, it rolls past
  it. A tick ahead counts as today's doing only when nothing was owed today
  (`dueDate > date`), which keeps the case `061eadd` fixed and stops B1's false
  "done". Upcoming shows an occurrence decided ahead as settled ("Skipped",
  "Done early"). TaskSkipSheet's Clear calls `clearOccurrence`; its own
  roll-forward goes.
- **One rule for any date.** `tasksOnDate(tasks, date)` in `utils/taskDay.ts`
  returns `{ open, setAside, done }`: for today, the buckets as now; for a
  future date, what's due or occurs then; for a past date, the log. `agenda.ts`
  (B3), `dayTimeline.ts` (B4), the Tasks tab, the Dashboard, the header count,
  the badge and the overview all read it. The Plan tab's tray gains today's
  overdue tasks. A test feeds one fixture set (catch-up, tick ahead, skip
  ahead, overdue weekly, override) to every surface's builder and asserts they
  agree.
- **Rows read the occurrence** (`resolveOccurrence`) on the Tasks tab, as the
  Dashboard does (B6).
- **Occurrence edits carry their date** (B5). The composer and Plan-tab edits
  take an `occurrenceDate`. For a repeating task the composer opens with a
  small switch at the top, **Thu 22 Oct only · All from now**, defaulting to
  the occurrence you opened and filling the form from that choice, so a series
  edit never inherits one day's exception. From the Plan tab, "all from now"
  changes the time and length only; moving the series to another weekday is an
  explicit action in the composer, never a side effect of a drag.
- **One count.** The header reads "4 left today · 2 done", the same numbers as
  the Today card; the estimate adds up today's open list, not Anytime.
- **The Plan block opens on tap:** a tap without movement opens the task page.
- **Data model:** none. **Migration:** none.

### 2. Task reminders that keep coming and open the task

As in the reminders section, points 1–5: the date in the id, a week of
occurrences, the occurrence's own time, `/?task=<id>`, a digest that names
what's due and is quiet on empty or finished days, and a separate switch for
per-task reminders. Tests: a daily task with a reminder yields seven ids with
seven dates; a plan uploaded after today's send still holds tomorrow's; the
digest is absent on a day with nothing due.

- **Data model:** `ReminderPrefs.taskReminders?: boolean` (in
  `profiles.reminder_prefs` jsonb). **Migration:** none.

### 3. The small ones

- **One undo model.** Delete, batch delete, batch complete, batch reschedule,
  skip and reschedule each show the undo toast, with the bin for a delete and
  `DAY_UNDO_ICON` for a decision about a day. The "This can't be undone"
  dialogs go. **Delete from an occurrence row** asks "Skip this one / Delete
  the whole series" (B11).
- **A way out of Task History** (B7): a back button like the task page's, day
  cells as labelled buttons, "Done", "Skipped", "Passed" in words, the date
  written out, your week start, custom category names, and no future skips in
  this month's counts. **Ask:** drop the flame streak? Tasks have none
  anywhere else.
- **The task page's button tells the truth** (B10): "Done today · Undo" for a
  repeat done today; "Do tomorrow's early" only when nothing is owed today.
- **Skip with a reason:** the shared closed list from habits and routines, asked
  after the skip so skipping stays one tap. `TaskLogEntry.reason?` in the
  `completion_log` JSONB. The note field resets per occurrence.
- **Roll-forward misses read as absences:** History shows them as "Passed" in
  the quiet tone, not red "Missed". The log is unchanged.
- **Reschedule** gains "Pick a date…" and appears for repeating tasks as "Skip
  this one" and "Plan it for another day" (once item 5 exists). The
  Dashboard's Reschedule opens the reschedule sheet, not the form.
- **Composer:** Enter adds the task; the reminder flag clears when the time
  isn't exact; removing a custom category asks first and says how many tasks
  use it.
- **Upcoming:** daily and weekday repeats show once, at their next occurrence,
  with "every day" on the row, not 45 times.
- **Settings copy:** "Daily summary" and "Task reminders" as two switches
  (item 2).
- **Accessibility:** roles and labels on swipe actions, rows and the sort
  control; distinct icons for Plan and History in the header.
- **Palette:** find any task by name; "Go to Plan" and "Go to Analytics".
- **Demo:** an undated task, a task with tags and an estimate, a custom-days
  repeat, and an occurrence with an override, so each of these can be seen.
- **Data model:** `TaskLogEntry.reason?: HabitSkipReason` (JSONB).
  **Migration:** none.

### 4. Capture in three seconds on the phone, with a parser you can trust

- **The parser first** (B9). A weekday is a whole word from a closed list (mon,
  monday, tue, tues, tuesday, …); "on Thursday" consumes "on"; "every other
  Tue" is every 2 weeks on Tuesday; "@morning / @evening" are day parts; a
  failed match leaves the words in the title. A test for every false positive
  in B9 and the ones like them ("satisfy", "monkey", "fries").
- **A capture bar** at the top of the Tasks tab, and a small + reachable from
  every tab on the phone, that opens straight into it with the keyboard up.
  iOS raises the keyboard only when focus happens inside the tap, so the bar
  is rendered and focused in the tap handler, not after a sheet animates in.
- **Live chips** under the line as you type: "Tomorrow · 9:00 · Work · High ·
  30m". Tap a chip to undo that reading, and its words go back into the title.
  The mis-parse you can't see is the one that hurts.
- **Enter adds and keeps the keyboard up** for the next one. "More" opens the
  full form with the draft filled in.
- **No date unless you type one.** A capture lands in Anytime (or, once item 5
  exists, Inbox / planned today when captured from Today) rather than being due
  today and red tomorrow. **Ask:** is that the default you want?
- **Desktop:** the same bar on the Tasks tab, and the palette shows the chips
  in its Create row.
- **Data model:** none. **Migration:** none.

### 5. Plan for today and Someday, apart from due dates

- **Two new ideas, one existing one:**
  - `plannedOn` — "I'm doing this on that day": Things' When, To Do's My Day.
    It's not a deadline, and missing it isn't overdue.
  - `someday` — parked; off the Today view's Anytime, in its own list, swept
    by the weekly review.
  - `dueDate` stays the deadline, and only a deadline goes red.
- **Today holds** what's due today or overdue, plus what's planned for today.
  Item 1's `tasksOnDate` reads `plannedOn`, so every surface agrees.
- **Plan your day:** a sheet on the Today view with suggestions: overdue, due
  today, due in the next three days, planned yesterday and not done, recently
  captured. A tap adds one to today; dragging onto the Plan tab gives it a time.
- **Overnight:** a plan for yesterday that wasn't done doesn't turn red; it
  shows under "Planned yesterday" in the suggestions until you decide.
- **A repeating task's occurrence** can be planned for another day through its
  override (`TaskOverride.plannedOn`): "Do Thursday's on Wednesday", without
  touching the series.
- **This Evening:** the Today view groups an evening day-part as "This
  evening", which the existing `dueTime` token already supports.
- **Data model:** `Task.plannedOn?: ISODateString`, `Task.someday?: boolean`,
  `TaskOverride.plannedOn?`.
- **Migration:** `0065_task_planned_and_someday.sql` (the number at the moment
  of writing): `planned_on date null`, `someday boolean not null default
false`. The service names them only when set or changed, so an ordinary task
  syncs against a database before the migration; setting one isn't safe
  before it, so the migration goes first. Mapper, service and convergence test
  extended.

### 6. A real task page

- **A row tap opens the page**, everywhere (the Tasks tab, Today, Up next, the
  Plan tab, the palette). Editing is a button on the page. On a wide screen the
  page opens beside the list rather than over it.
- **On the page:** notes, multi-line, with links you can open; steps (item 7);
  created, completed and due dates; the moves (item 8); and actions — Done,
  Skip with a reason, Reschedule, Plan for today, Edit, Delete with undo.
- **A repeating task's history,** from the log it already has: the last twelve
  occurrences, each with done, done late, skipped (and why), or passed, plus a
  plain count ("9 of 12 done, 2 skipped"). It's a count, never a score.
- **Data model:** none. **Migration:** none.

### 7. Checklist steps

Before designing this: **what went wrong the first time?** From the code in
`1824658`, these are the guesses:

- steps lived on the task, so a repeating task's ticks never reset for the
  next occurrence;
- they could only be ticked inside the edit form or the detail page, which is
  two taps deep;
- ticking the last step finished a one-off by itself (`tasksStore.update`'s
  roll-up);
- the row showed "2/5" and nothing else.

A design that answers each:

- **Tick steps from the row:** a row with steps expands in place, so you never
  have to open the form.
- **Repeats reset:** `TaskStep { id, title, doneOn? }`, where a step counts as
  done for an occurrence only when `doneOn` is that occurrence's date. No
  separate log is needed.
- **No auto-finish:** the last step offers "All steps done — finish the task?"
  and leaves the decision to you.
- **A step can become its own task** (it keeps the parent's category and plan).
- **Data model:** `Task.steps?: TaskStep[]`. **Migration:** none (the `steps`
  JSONB column exists, default `[]`); the mapper and service start reading and
  writing it.

### 8. Moves recorded, and a Slipping view

- **Every move of a due date or plan is kept:** reschedule, batch reschedule,
  a changed date in the form, a drag onto another day. The series rolling
  forward isn't a move.
- **Shown:** "Moved 4× · first due 2 Oct" on the row once it's moved three
  times, and the moves on the task page.
- **Slipping,** a built-in view: moved three or more times, or overdue for more
  than a week. It's offered calmly ("These keep moving. Plan, park or let
  go?"), with Plan today / Someday / Delete on each.
- **Analytics (your area, a proposal only):** task latency could measure from
  the first due date, so a reschedule stops making a task look punctual.
- **Data model:** `Task.moves?: { from?: ISODateString; to?: ISODateString;
at: ISODateTimeString; field: 'due' | 'planned' }[]`.
- **Migration:** `00NN_task_moves.sql`, one JSONB column, an array check.

### 9. Recurrence with real rules, sharing the habits engine

- **One rule object** for the cases the brief names: every N days / weeks /
  months / years; on these weekdays; on day N or the last day; the 2nd Tuesday
  or last Friday; from when it's done ("every!"); ending never, on a date, or
  after N times.
- **One engine.** The day-matching half of `isHabitDueOn` (interval from an
  anchor, weekdays, day of month clamped to month-end, nth / last weekday,
  `streak.ts:132-163`) moves to `utils/schedule.ts`, and habits and tasks both
  call it. `nextOccurrence` becomes "the next day the rule matches", searched
  forward within a bound. Habits keep their own pauses, schedule history and
  span targets.
- **Anchored to the rule, not the current due date,** so moving one
  occurrence's plan never moves the weekday.
- **"Every!"** sets the next due date from the day it's done; the log still
  files the occurrence under its own date.
- **The form** gets a small builder in place of the chip row. The parser
  learns "every 3 days", "every other Tue", "last day of the month", "2nd
  Tuesday", "every! 2 weeks".
- **Data model:** `Task.recurrenceRule?` (JSONB). `recurrence` keeps its
  nearest preset so an older client still reads something sensible.
- **Migration:** `00NN_task_recurrence_rule.sql`, one JSONB column with an
  object check.

### 10. Reminders, more

- **Day parts remind** at the start of their part, when the task's reminder is
  on.
- **A lead time:** at the time, or 5, 15, 30 or 60 minutes before.
- **More than one per task:** "the day before at 18:00", plus "at the time".
- **Snooze:** opening a reminded task offers "Remind me in 1 hour / tonight /
  tomorrow morning" as a one-off.
- **Data model:** `Task.reminders?: { offsetMinutes?: number; at?: string;
snoozedUntil?: ISODateTimeString }[]`, with `reminderEnabled` kept as "the
  default one" for older clients.
- **Migration:** `00NN_task_reminders.sql`, one JSONB column.

### 11. A guided weekly review

Offered as a quiet card on Today, on the day your week starts, and from the
Tasks tab:

1. **Overdue, one at a time:** Do today · Reschedule · Someday · Delete, each
   undoable.
2. **Slipping** (item 8).
3. **Next week:** each day's load against the Plan tab's free time.
4. **Anytime and Someday swept:** plan, keep or let go.
5. **What got done:** a count and the list, with no score, streak or
   comparison.

Finishing it records `lastWeeklyReviewAt` (`markWeeklyReviewed` exists).

- **Data model:** none. **Migration:** none.

### 12. Lists: categories become lists, with sections

**What reads `category` today:** the row's dot, label and checkbox colour
(`TaskRow.tsx:78-82`, `:249`), the task page, the Plan block's colour
(`TimelineScreen.tsx:144-150`), Up next's label (`TodayAgenda.tsx:241`), Task
History, the Tasks-tab filter and saved views (`taskViews.ts:106-109`), the
palette's `#token` (`quickParse.ts:122-133`) and the CSV export
(`historyExport.ts:186`). **Analytics and the research dataset never read it.**
Custom categories already live on the account (`profiles.custom_categories`,
migration 0035).

**The trade-off:**

- **A. Categories become lists** (recommended). Every task is in one list,
  stored in the existing column. The eight built-ins become starter lists you
  can rename, recolour, archive and reorder, and your own lists are the custom
  categories you already have. Sections are an optional heading inside a list.
  - For: one idea instead of two; no data migration for membership; nothing in
    Analytics moves.
  - Against: "Health" and "Errands" are areas, not projects, so a project like
    "Kitchen reno" sits beside them as a peer.
- **B. Lists beside categories:** a `listId` as well as the category. Areas and
  projects can both be expressed, but every row and every form carries two
  ideas, and the composer gets longer when item 4 wants it shorter.
- **C. No lists; a project is a task with steps** (item 7). Cheapest, but no
  sections, and a project's steps can't be planned onto days.

For A:

- **Data model:** `Task.section?: string`; `CustomCategory` gains
  `sections?: string[]`, `archived?: boolean` and `order?: number`, all inside
  `profiles.custom_categories` JSON.
- **Migration:** `00NN_task_section.sql`, one nullable text column.
- **UI:** a list's page in place of the category chip filter, and lists in the
  desktop sidebar.

**This one is your call.**

### 13. Desktop power

On the Tasks tab, with focus in the list:

- **Keys:** j / k move, x done, e edit, t plan today, s skip, r reschedule (the
  sheet, with a date picker), Delete with undo, / to search, n for the capture
  bar. A key with ⌘ or Ctrl is left alone, as in routines' focus keys.
- **Selection:** shift-click selects a range, ⌘-click adds one.
- **Dragging:** drag a task onto a day in Upcoming, or onto the Plan tab's grid
  from the list.
- **Data model:** none. **Migration:** none.

### 14. Saved views on the account

Saved views move from the device to the account, so a view saved on the laptop
is on the phone. Search stays out of them.

- **Data model:** `UserProfile.taskViews?`.
- **Migration:** `00NN_profile_task_views.sql`, one JSONB column on `profiles`.

---

## Things that must stay true: checked

As found in this audit.

- **Completed ≠ skipped ≠ missed; a late tick files under the day it was due:**
  held in the record (`taskHistory.ts:21-45`, `taskDay.ts:46-55`). **Broken**
  by B1, where days vanish with no entry. History shows the store's own
  roll-forward misses as red decisions.
- **Recurrence belongs to the series; occurrences diverge only through
  `overrides`:** held for the form (`TaskOverride` excludes recurrence and the
  date, `types/index.ts:113-115`). **Broken in effect** by a Plan-tab series
  edit writing a new due date (B5), and by B1.
- **`recurrenceAnchorDay` keeps month-end tasks from drifting:** held in the
  store (`tasksStore.ts:360`, `:423`). TaskSkipSheet's Clear ignores it
  (`TaskSkipSheet.tsx:67`).
- **The Tasks screen, Dashboard, `agenda.ts` and the Plan tab agree on today:**
  **not held** (B3, B4, B6, B8).
- **Loading ≠ empty:** held (`TasksScreen.tsx:567-568`,
  `DashboardScreen.tsx:744-750`).
- **Search is transient; view, sort and category persist:** held
  (`TasksScreen.tsx:73-89`).

---

## Questions for you

1. **Steps (item 7):** what went wrong when steps existed? _Answered: add them
   again — built with item 7._
2. **Lists (item 12):** A, B or C? _Still open._
3. **Capture (item 4):** should a captured task have no date unless you type
   one? _Answered: no date — built with item 4._
4. **Task History:** keep the flame streak, or drop it like routines did?
   _Answered: keep it — made fair with item 7._
