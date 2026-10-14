# Habits audit

Phase 1 of [`habits.md`](./habits.md). Nothing in the code was changed to
write this. Evidence is `file:line` against `main` at `80f5f7e`, plus a walk of
the demo on Tuesday 13 October 2026 at 375px (dark) and desktop width (light).

**Bugs** are ordered by how often they mislead you. **Improvements** are ranked
by _how much it changes your day_ × _effort_, with a design, the data-model
change and the migration for each. The next free migration number today is
`0051`; take it again at the moment of writing, in case another session has.

---

## Where it stands — 14 October 2026

Every item on the ranked list is built; 20, habit stacking, came with the
routines work. Each was applied to production only after your yes, migration
first, then pushed.

| #      | What                                      | Commit    | Migration                  |
| ------ | ----------------------------------------- | --------- | -------------------------- |
| 1–7    | Due today everywhere, honest labels, more | `5b29ada` | —                          |
| B10…   | The three small bugs the audit left open  | `e35545d` | —                          |
| 8      | Habits you measure                        | `b928aff` | 0051                       |
| —      | Any icon or emoji, more colours           | `d9ec9b5` | —                          |
| 10     | Parts of the day, your own order          | `0408e70` | 0052                       |
| 11     | Pause one habit, or all for a holiday     | `739804a` | 0053                       |
| 12     | A schedule's history                      | `4a7c7c1` | 0054                       |
| 13     | Quit habits                               | `ea7e677` | 0055                       |
| 14     | Per month, in N days, on pace             | `2f3dd98` | —                          |
| 15     | Timed habits                              | `c970efc` | 0056                       |
| 16     | Notes on a day                            | `82eb5b3` | 0057                       |
| 9      | Reminders that reach a closed phone       | `cf77cf3` | 0058 + function + schedule |
| 17     | Start date and challenges                 | `18f2ba2` | 0059                       |
| 18     | Starters in the composer                  | `440c171` | —                          |
| 19     | A count on the app icon                   | `90d0b70` | 0060 + function redeploy   |
| Polish | Phase 3, below                            | (next)    | —                          |

**Left, and why:**

- **20, habit stacking** — built with the routines work (item 5 of
  `docs/elevate/routines-audit.md`): a step can count toward a habit, and the
  habit card says "Done in Morning flow".
- **`goal` on a challenge** — not built on purpose: the description already
  says what a habit is for, and a number beside the rate would be a second
  definition of success.
- **The badge between reminders** shows the count as of the last time the app
  or a reminder set it; a web app cannot change its icon on its own.
- **Push is proven up to the phone's push service.** Delivery to the phone is
  the one step only a real device can show; the first reminder is due at 11:24.

## Phase 3 — polish

- **Reminders ran out after a week of no habit edits.** They are laid down a
  week ahead and were only rebuilt when a habit or a preference changed — a
  comment said "and on foreground", and nothing did. Now the first open of each
  new day rebuilds them too (`useReminderSync`), on the phone and in the push
  plan, without rescheduling on every return to the app.
- **Loading:** the Habits tab showed "No habits yet" while a signed-in
  account's habits were still loading; it now holds a skeleton, as the
  Dashboard does.
- **Undo:** archiving a habit offers Undo, as deleting already did.
- **Screen readers:** a heatmap day says when it has a note; each row of
  History's habit table is read as one sentence ("Read, 13 of 13 scheduled
  days, a run of 14, 2 notes, last 14 days") instead of fourteen silent cells.
- **Offline:** the push plan is not uploaded, and no error reported, while the
  device is offline; the next change or the next day sends it.
- Checked and already right: reduced motion (every layout animation and the
  check's own animation stand down), dark mode on every new surface, empty
  states (each new section is absent rather than empty).

---

## Shipped — items 1–7 (13 October 2026, uncommitted)

All seven built end to end, no migration. `npm run verify` green (1,336 tests);
checked in the demo at 375px dark and 1280px light.

| #   | What                                      | Where                                                                                                                                                                                                                                                                                                                                                                                                         |
| --- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | One "due today" selector everywhere       | `utils/habitDay.ts` (`habitsForDay`, `dayCount`, `isScheduledOn`); Habits screen, Dashboard and Up next all call it. Habits now reads "4 of 6 today", like the Dashboard, with a collapsed **Not today** section and skips named. A habit is never due before it existed.                                                                                                                                     |
| 2   | Schedule-honest labels and numbers        | `cadenceLabel` / `timesLabel` (`constants/habits.ts`): "Mon, Wed, Fri", "3 walks a week", "8 glasses a day". `weekProgress` replaces `n/7`. Up next says "this week" for weekly progress; the card says "today" only on today. The composer's monthly target says "each due day". The schedule-blind `completionRate` and `completeDaysInWeek` are gone. The demo logs Mon/Wed/Fri habits only on those days. |
| 3   | An honest second number beside the streak | **Last 30 days** on the detail screen: "9 of 13 scheduled days" with its range, from the Analytics roll-up — one engine, one rate. Not a strength score (see I3). Hidden for archived habits, whose days since archiving would read as missed.                                                                                                                                                                |
| 4   | Reminders only on due days, not once done | `habitReminderPlan` (`reminderScheduler.ts`): one-off reminders on due dates a week ahead, nearest 40, dropping today once done or skipped; rebuilt on every change and, since the polish pass, on each new day. Copy: "When you're ready." The composer says, on the web, that nothing fires there yet.                                                                                                      |
| 5   | Archived list with restore                | **Archived (n)** at the foot of Habits → `ArchivedHabitsSheet`; `unarchive` in the store; Restore on an archived habit's detail screen; History keeps archived habits' recent days, labelled. Demo has one ("No phone in bed").                                                                                                                                                                               |
| 6   | Milestones, wired                         | `utils/milestones.ts` + `MilestoneToast`: 7 / 30 / 66 / 100 days (4 / 12 / 26 / 52 weeks), at the streak the screens show (grace window included), once per habit per day. Demo: log Journal for the seven-day one.                                                                                                                                                                                           |
| 7   | Edit any past day from the heatmap        | Heatmap cells open `HabitDaySheet` (log, take one off, all-of-target, skip, clear); paged 13 weeks at a time back to the habit's first day; skip and not-due days drawn distinctly.                                                                                                                                                                                                                           |

**Found and fixed on the way:**

- The skip sheet's **Complete** and **Clear** acted on _today_ whatever day was
  open — marking last Tuesday done from the day strip ticked today. It now acts
  on its own date, and its wording follows ("Skip 6 Oct · miss").
- **Complete** on a multi-count habit added one tap; it now fills the day to its
  target (`fillDate`). **Clear** removed one; it now clears the day (`clearDate`).
- The detail screen told you "Streaks forgive a rest day — only two missed days
  in a row break one", which the strict streak stopped being true of. Corrected.
- The card's meta line wraps by whole pieces at phone width (B11, first item).
- The card's 7-day strip draws a not-due day as an outline, not as a miss.

**Left, at the time:** everything from 8 down (all since built — see the
table at the top). B10 (weekly streaks and excused weeks), the monthly
29th–31st case and the long-press-only "take one off" were fixed straight
after, in `e35545d`.

---

## Shipped — item 8, measurable habits (needs migration 0051)

A habit can be measured in an amount ("2,000 ml", "20 pages") or minutes
instead of counted in taps. `measure` and `amount_log` on the habit row
(`0051_habit_measures.sql`); `completedDates` holds a day once its amounts reach
the target, so the streak, the rates, Analytics and the export count days met
and know nothing about amounts (`utils/habitMeasure.ts`). Logging is the ring →
a chip (two taps), or a typed amount; long-press, the screen-reader action or
"Take off the last" removes the last amount. Composer: Times / Amount / Minutes.
The demo's "Read" is measured in pages.

At least only: an at-most target would read a silent day as a success, which is
quit-habit territory (item 13). Not for weekly habits yet: "150 min a week"
needs a period of its own. An ordinary habit never names the new columns, so a
database before 0051 is safe to sync against — but a measured habit is not, so
the migration goes first.

---

## Shipped — items 10, 11 and 12 (migrations 0052, 0053, 0054)

- **10. Parts of the day and your own order** (`0408e70`, `sort_index`): the
  Habits tab groups by Morning, Afternoon, Evening and Anytime from each
  habit's time, and within a part keeps the order you set with Reorder (drag on
  touch, arrows on desktop and keyboard). The category filter became a
  dropdown, with categories of your own.
- **11. Pause** (`739804a`, `pauses`): one habit, or all of them for a holiday,
  from a day, for a week, two, to a date or until resumed. A paused day is not
  due anywhere — list, streak, rates, Analytics, reminders — and reads as
  paused, not as a run of skips.
- **12. A schedule's history** (`4a7c7c1`, `schedule_log`): an edit to a
  habit's schedule applies from the day of the edit; the days before are read
  by the schedule they had (B8). The detail screen says when it changed and
  what it was before.

---

## Shipped — item 13, quit habits (needs migration 0055)

A habit can be built or broken, chosen when it is made. A quit habit logs
**slips** in its own `slip_log`, never in `completedDates`, with an optional
daily `allowance` for cutting down rather than stopping
(`0055_quit_habits.sql`, `utils/habitQuit.ts`). The counter is calendar days
since the last day over the allowance (a slip yesterday is "1 day", one today
"Starting again today"); the best is the highest it has ever read.

Rather than invert the streak, a quit habit is simply never due:
`isHabitDueOn` says no, so it is out of the day's count, the streak, Up next,
the reminders, the adherence rates, the time-of-day finding, the research
export and the occurrence dataset from that one check, with explicit filters
where a reader lists habits without asking (`habitsForDay` gives it a `quit`
bucket; History's table leaves it out). Habits tab: a "Quitting" section with a
Slip button and a minus. Detail screen: the counter, Longest / Clear / Slips
over 30 days, and a slip heatmap whose days open a sheet to add or take off a
slip. Every figure says _recorded_: an empty day is all the app knows, not
proof. The history CSV gains a row per slip day. "Pause all" leaves quit habits
alone — there is nothing due to pause. Demo: "No phone in bed" (none allowed)
and "Fewer coffees" (two a day).

An ordinary habit never names the new columns, so syncing against a database
before 0055 stays safe; a quit habit does not, so the migration goes first.

---

## Shipped — item 14, per month and per N days, on pace (no migration)

Two cadences with a target across a span, as weekly has always had across its
week: `perMonth` (a calendar month) and `perDays` (N days). `streak.ts` now
knows spans in general (`isSpanCadence`, `spanOf`), and every place that said
`cadence === 'weekly'` for "the target is across several days" asks that
instead — the streak (in spans, a set-aside span invisible), the rates
(whole spans only), the history table, the heatmap, the day sheet, reminders,
milestones (months get 3, 6, 12, 24).

**Fixed stretches, not "any N days".** A `perDays` habit runs in back-to-back
stretches from the day it took the schedule, the way weeks run from Monday,
using the `interval_days` / `interval_start_date` columns `interval` already
has. A sliding window counts each completion in N windows at once, so neither
a streak nor a rate of them would mean what it says, and "days left" would
have no answer. This is a change from the item as written above.

**On pace** is the arithmetic, said where the habit is: "1 of 2 this month · 19
days left" on the card, the detail screen, Today and Up next. A per-month or
per-stretch reminder fires only near the end of a span still short — when the
days left are no more than twice what is needed — so twice a month is not
thirty nudges. Weekly reminders keep their weekday.

Whole spans in Analytics means a 14- or 28-day window holds no whole month: a
per-month habit is then named under the plot ("not on the plot yet … a longer
window will") rather than missing from it. A span ending today is now pending
until decided, as an unlogged today is — before, a week was counted as missed
on its Sunday morning. Research export schema 6: occurrences gain `period_end`
and the periods `month` and `stretch`; the Python loader reads 6 and says what
5 lacks, with the fixtures regenerated (a stretch habit added to them).

The cadence check constraint went in 0036 and both interval columns exist, so
nothing to migrate. Demo: "Call Gran" twice a month, "Swim" three in every ten
days.

---

## Shipped — item 15, timed habits (needs migration 0056)

A habit measured in minutes can be timed: Start on its card (on today's view)
or its detail screen, Stop to log. Only the start is stored, as
`timer_started_at` on the habit row (`0056_habit_timer.sql`); the minutes are
worked out from it when it stops (`utils/habitTimer.ts`), so closing, reloading
or backgrounding the app loses nothing, and a timer started on one device can
be stopped on another. The minutes go into `amount_log` like any amount, so
the streak, rates and export need nothing new — against the day the session
began, so a sit from 23:50 belongs to that evening. Under half a minute logs
nothing (a tap, not a session); over three times the target, and never under
three hours, Stop asks for the minutes first, prefilled, with Discard beside
it. The display ticks once a second and only the timer redraws. The demo's
"Morning meditation" is now in minutes.

Ordinary habits never name the new column, so syncing against a database
before 0056 is safe; starting a timer is not, so the migration goes first.

---

## Shipped — item 16, notes on a day (needs migration 0057)

One note a day per habit, up to 500 characters, as `notes` on the habit row
(`0057_habit_notes.sql`, `utils/habitNotes.ts`). Written in the day sheet —
quit habits' included — and saved when the field is left or the sheet closes;
a blank note removes the day. Read on the detail screen (the latest five, each
opening its day), in History (a dot on the day's cell in the table, the text in
the day's card) and in the person's own history CSV. Never in the research
export, which carries no free text: a test writes a marked note into the
export's own fixture input and checks no trace of it comes out. The heatmap's
hint now says notes are there.

Ordinary habits never name the new column; a note does, so the migration goes
first.

---

## Shipped — item 9, reminders that reach the phone (needs migration 0058, a function deploy and a schedule)

Built once, for habits, routines, tasks, the check-in and the reflection.

**The app still decides; the server only sends.** `reminderScheduler.ts` now
builds one plan (`reminderPlan`): the phone's local notifications read it, and
`pushPlan` turns the same plan into a week of instants for the server — a daily
nudge becomes one per day, today's left out once it is done. Every signed-in
device uploads it after a change (debounced, skipped when unchanged), so a habit
done on the laptop takes its reminder off the phone. The server knows nothing
of habits, timezones or preferences and so cannot disagree with the app.
Because any device may upload it, reminder preferences moved to the account
(`profiles.reminder_prefs`), newer winning at sign-in.

**Server** (`0058_push_reminders.sql`): `push_subscriptions` and `push_plan`,
owner-only under RLS and never on realtime; `replace_push_plan` and
`save_push_subscription` for the app; `claim_due_pushes` and
`check_send_reminders_token` for the sender only. The `send-reminders` edge
function runs every minute from pg_cron with a token made inside Postgres and
kept in Vault — it never leaves the database. What is due is claimed once and
sent once; more than fifteen minutes late, it is dropped rather than sent; a
subscription its push service calls gone is forgotten. The Web Push crypto is
written on WebCrypto (`_shared/webPush.ts`) and reproduces RFC 8291's worked
example byte for byte. pgTAP: 255 tests, the new tables and functions included,
and the claim's once-only and staleness rules.

**On the phone:** Settings → Reminders → "Get reminders on this device", which
asks from the tap. iPhone and iPad only allow it to the Home Screen app, and
the card says so instead of offering a button that cannot work. The service
worker shows the reminder and opens the app on a tap.

**Cost:** nothing. Web Push is free; one function call a minute is ~43,000 a
month against Supabase's 500,000 free.

---

## Shipped — item 17, a start date and challenges (needs migration 0059)

`start_date` and `end_date` on the habit (`0059_habit_start_and_end.sql`,
`utils/habitLife.ts`). A habit can start on a later day (set up now for
Monday: nothing is due or reminded before it) or an earlier one (carried over
from somewhere else: its days count from then, to be logged from its
calendar). Every rule that read "nothing before the habit existed" from
`createdAt` — the day's list, the streak's anchors, the rates and Analytics,
the research dataset, the heatmap, the quit counter, the first schedule-log
entry — reads `habitStart` instead, and stepped schedules anchor on the start.

A challenge is a length: 7, 14, 21, 30, 66 or 100 days from the start.
`isHabitDueOn` stops at its last day, so it leaves the day's list, the rates
and the reminders at once; the Habits tab keeps it under "Finished
challenges". The card says "Day 12 of 30"; the detail screen "10 of 11 kept so
far · ends 1 Nov" and, when it is over, the result with Keep it going (the end
goes, the days counted stay) or Archive. The score is counted from the same
periods as the rates (`habitChallenge.ts`), so the two cannot disagree; a quit
habit's challenge counts the days nothing over its allowance was recorded.

**Not built: `goal`.** The description already holds what a habit is for, and
a numeric goal beside the rate would be a second definition of success.

Demo: "Cold shower", a 30-day challenge eleven days in.

---

## Shipped — item 18, starters in the composer (no migration)

"Start from", above the name of a new habit: Drink water (2,000 ml a day),
Read (20 pages, evenings), Meditate (10 minutes, mornings — timeable), Long
walk (three a week), Strength session (Monday, Wednesday, Friday at 17:30),
Call someone I love (twice a month) and No phone in bed (a habit to break). A
tap fills the form and says in a line what the schedule means; nothing is
created until "Create habit", and everything stays editable. Each shows a
different way a habit can be kept, so the row doubles as a tour of the
composer. A test holds every template to a real icon, category and schedule,
and creates each one through the store (`constants/habitTemplates.ts`).

---

## Shipped — item 19, a count on the app icon (needs migration 0060 and a function redeploy)

Settings → Reminders → "Count on the app icon", off by default, shown only
where the browser can badge an installed app. The number is the habits still
to do today — due, not done, not set aside (`openCount`, the same count as
"4 of 6") — and at zero there is no badge at all. It is part of the reminder
preferences, so it follows the account.

A web app can only set its badge while it runs, which would leave last
night's "3" on the icon all morning. So each reminder in the push plan carries
the count for its own day (`push_plan.badge`, `0060_push_badge.sql`), and the
service worker sets it as the reminder arrives: the first one of a morning
replaces last night's. Between reminders, the icon shows the count as of the
last time the app or a reminder set it — said here rather than hidden.

---

## Corrections to the prompt

- **The Plan tab shows no habits at all.** `TimelineScreen.tsx` reads tasks and
  routines only (imports at `TimelineScreen.tsx:25-29`). "Plan, History and
  Analytics all agree" is true of Plan only because it says nothing.
- **The history table is on History, not on the habit detail screen.** It is
  used in `HistoryScreen.tsx`, shows 14 days (`HabitHistoryTable.tsx:12`), and
  is read-only. The detail screen has the heatmap instead: 13 weeks
  (`HabitHeatmap.tsx:22`), also read-only.
- **Skipping is not long-press only.** Each card has a "…" button that opens the
  skip sheet (`HabitCard.tsx:147-156`). What _is_ long-press only is taking one
  off a multi-count habit (`HabitStepper.tsx:146,179`).
- **Milestones do not exist yet.** `streakMilestone` is defined in
  `completionFeedback.ts:13,40,68` and nothing ever triggers it.

---

## Bugs

### B1. The Habits screen shows habits on days they are not due — and disagrees with the Dashboard

Confirmed (known gap 1). `HabitsScreen.tsx` never calls `isHabitDueOn`: the
list (`:74-80`), the header count (`:104-105`), the ring (`:196-201`) and the
day-strip dots (`:130-131`) all use every active habit. The Dashboard
(`DashboardScreen.tsx:991`) and Up next (`agenda.ts:147`) filter by schedule.

In the demo on a Tuesday, the **first** row on the Habits screen is Strength
session, a Monday–Wednesday–Friday habit, sorted to the top because it has a
time and is "open". The Habits screen says **4 of 7 today**; the Dashboard says
**4 of 6 done**, for the same day.

### B2. The Habits header and its ring use different totals

Even setting B1 aside: the ring's fill excludes skipped habits
(`HabitsScreen.tsx:94-96`), but the label under it and the header count divide by
every habit (`:105`, `:200`). Skip one habit and the label reads "3/7" while the
ring is drawn as 3/6. The Dashboard does this correctly — it takes skips out of
both halves and names them (`DashboardScreen.tsx:995-1000`).

### B3. Every habit that isn't weekly is labelled "Daily"

`HabitDetailScreen.tsx:161-162` prints `Weekly` or `Daily`, nothing else, and
the reminder line does the same (`:125-127`). Strength session reads
"Movement · **Daily** · 1× per day" and "Reminder · **Daily** · 5:30 PM". The
period label, streak unit and the "this week" stat branch on the same binary
(`:79-81`).

### B4. "Last 30" and "this week" ignore the schedule

- `completionRate` (`streak.ts:261-270`) steps over every calendar day, so a
  Mon/Wed/Fri habit kept perfectly scores about 43%. It also counts today, still
  in progress, as a miss. It is the detail screen's **Last 30**
  (`HabitDetailScreen.tsx:236`).
- `completeDaysInWeek` (`streak.ts:247-258`) is shown as `n/7` on every card
  (`HabitCard.tsx:139`) and on the detail screen (`HabitDetailScreen.tsx:220-222`),
  so the same habit tops out at 3/7.
- Analytics already counts these correctly (`buildHabitPeriods`,
  `analytics/habits.ts`), so the detail screen and Analytics give two different
  rates for one habit.

### B5. A monthly habit's target says "per month" and is counted on one day

The composer labels the target "N× per month" for a monthly habit
(`HabitComposer.tsx:359-361`), but `periodCompletions` sums over a period only
for weekly habits (`streak.ts:50-54`). A monthly "3× per month" needs three
completions **on its one due date**.

### B6. Reminders fire every day for four of the six schedules — and after you've done it

Confirmed (known gap 3), on the native app:

- Only `weekly` gets a weekly reminder; every other cadence calls
  `scheduleDaily` (`reminderScheduler.ts:146-156`), so a Mon/Wed/Fri habit
  nudges seven days a week.
- A daily local notification cannot know the habit is already done or skipped
  today, and fires anyway.
- The copy is "A gentle nudge to keep your streak alive." (`:144`) — the one
  place the app leans on the streak to motivate.

On the web nothing fires at all: `notifications.isSupported()` is false there
(`notifications.ts:31-33`) and `reconcile` returns at once
(`reminderScheduler.ts:120`). The composer still lets you switch on **Remind
me** on the web with no word that it will never fire.

### B7. Weekly progress is labelled "today"

Up next shows the weekly Long walk as **"1/3 walks today"**
(`TodayAgenda.tsx:291`); the 1 is this week's. The habit card does the same for
any multi-count habit even when you are viewing a past day
(`HabitCard.tsx:135`).

### B8. Changing a habit's schedule rewrites its past

Every reader — streak, cards, detail, Analytics — asks `isHabitDueOn` with the
habit's **current** schedule. Change a daily habit to Mon/Wed/Fri and every past
Tuesday stops being a miss and becomes a day it was never due; the streak and the
rates jump. Nothing records the old schedule. This is the habit-level version of
the instrument-change ledger Analytics just got.

### B9. The demo logs habits on days they aren't due

`buildHistory` (`demoSeed.ts:351-364`) ignores the schedule. Strength session
(Mon/Wed/Fri) has Tuesday and Thursday completions — visible in its heatmap — and
its "Longest 13d" and "Last 30 63%" come from them. Every screenshot of a
non-daily habit in demo mode is currently wrong in a way real data would not be.

### B10. A weekly streak breaks on an excused week

The weekly branch of `currentStreak` (`streak.ts:143-157`) and `longestStreak`
(`:203-219`) never look at skips or grace days. The daily branch treats an
excused skip as invisible; a weekly habit set aside for a week with an excused
skip loses its run.

### B11. Smaller

- **Phone width:** the meta line under a habit name wraps mid-phrase — "5:30 PM
  ·" on one line, "A fresh week" broken over two (`HabitCard.tsx:98-140`,
  `metaRow`). Same for "Start this week · 1/3 walks".
- **Accessibility:** taking one off a multi-count habit is long-press only
  (`HabitStepper.tsx:146,179`); no keyboard or screen-reader path, and no
  `accessibilityActions`.
- **Monthly on the 29th–31st** is never due in a shorter month
  (`streak.ts:73-76`). Unreachable from the composer today, which offers only
  1/5/10/15/20/25 (`HabitComposer.tsx:346`), but reachable from data.
- **Archived habits drop out of History** (`HistoryScreen.tsx:151`), so their
  past disappears from every screen, not just the list.
- **Heatmap:** a day the habit isn't due draws exactly like a missed day.

---

## Known gaps, verified

| #   | Gap                                        | Verdict                                                                                                                                                                                                                 |
| --- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Habits screen ignores the schedule         | **Confirmed**, and worse — see B1, B2.                                                                                                                                                                                  |
| 2   | Units are labels only                      | **Confirmed.** The unit is dropped unless the target is above 1 (`HabitComposer.tsx:94`); the target steps one at a time to 99 (`:383`). "Read 30 min" is 29 presses to set up and 30 taps a day.                       |
| 3   | Reminders ignore cadence; one time; no web | **Confirmed**, all three (B6). Also: fires when already done or skipped. A day-part time ("Morning") never fires (`reminderScheduler.ts:137`); the composer handles that by disabling it (`HabitComposer.tsx:102-104`). |
| 4   | Archived habits vanish                     | **Confirmed.** `archive` sets the flag (`habitsStore.ts:290-291`); no action or screen clears it. `restore` (`:325`) is undo-delete, not un-archive. They also vanish from History.                                     |
| 5   | No manual order or time-of-day sections    | **Confirmed.** Sorted by time then name (`dayOrder.ts:68-89`). Tasks already have the pattern: `sortIndex` (`types/index.ts:159-162`).                                                                                  |
| 6   | Frequency is limited                       | **Confirmed**, plus B5: monthly's target label promises "per month".                                                                                                                                                    |
| 7   | No quit habits                             | **Confirmed.**                                                                                                                                                                                                          |
| 8   | No note, pause, start date or challenge    | **Confirmed.** Notes exist on skips only. `intervalStartDate` exists on the model but the composer never sets it, so "every 2 days" always counts from the day you made the habit.                                      |
| 9   | The streak is the only headline number     | **Confirmed on the habit screens.** Analytics already shows each habit's rate with its range; the detail screen doesn't. See the strength-score caveat in I3.                                                           |

---

## Benchmark

| Area        | Feature                                    | life-os | Evidence                                                                                 |
| ----------- | ------------------------------------------ | ------- | ---------------------------------------------------------------------------------------- |
| Today list  | Only what's due today                      | partial | Dashboard `DashboardScreen.tsx:991`, Up next `agenda.ts:147` yes; Habits screen no (B1)  |
|             | Grouped by time of day                     | missing | Sorted only, `dayOrder.ts:68-89`                                                         |
|             | Manual order                               | missing | No `sortIndex` on `Habit`                                                                |
|             | Done items easy to undo                    | have    | Tap toggles a 1× habit; long-press −1 on multi (`HabitStepper.tsx:146,179`) — touch only |
| Habit types | Yes / no                                   | have    | `HabitStepper.tsx`                                                                       |
|             | Count                                      | have    | `targetPerPeriod`, progress ring                                                         |
|             | Measurable, units, at least / at most      | missing | `unit` is a label (`HabitComposer.tsx:94`)                                               |
|             | Timed                                      | missing | —                                                                                        |
|             | Quit / negative                            | missing | —                                                                                        |
| Frequency   | Daily, specific days, every N days, X/week | have    | `streak.ts:57-96`, `:50-54`                                                              |
|             | X per month                                | missing | `monthly` is one date; label says otherwise (B5)                                         |
|             | X in N days                                | missing | —                                                                                        |
| Logging     | One tap                                    | have    | —                                                                                        |
|             | Enter a value                              | missing | —                                                                                        |
|             | Edit any past day from a calendar          | partial | 14-day strip only (`HabitsScreen.tsx:38`); heatmap and history table read-only           |
|             | Note on a check-in                         | missing | Skip notes only (`habitsStore.ts:355-360`)                                               |
| Breaks      | Skip vs fail                               | have    | `keepStreak`, reasons, note — `HabitSkipSheet.tsx`, `streak.ts:131-135`                  |
|             | Off / vacation mode                        | missing | Per-day excused skips only                                                               |
|             | "Never miss twice"                         | missing | —                                                                                        |
| Progress    | Current and best streak                    | have    | `HabitDetailScreen.tsx:207-216`                                                          |
|             | Habit-strength score                       | missing | Deliberately — see I3                                                                    |
|             | Completion rate                            | partial | Schedule-blind (B4)                                                                      |
|             | Year heatmap                               | partial | 13 weeks (`HabitHeatmap.tsx:22`)                                                         |
|             | Monthly calendar                           | missing | —                                                                                        |
|             | Trends                                     | partial | In Analytics (rate, range, usual time of day), not on the habit                          |
| Reminders   | Several per habit                          | missing | One `reminderTime`                                                                       |
|             | Only on due days                           | missing | B6                                                                                       |
|             | Reliable on the phone (PWA)                | missing | `notifications.ts:31-33`                                                                 |
| Motivation  | Milestone celebrations                     | missing | Defined, never fired                                                                     |
|             | Identity framing                           | missing | `description` exists and could carry it                                                  |
|             | Habit stacking                             | missing | No `habitId` on routine steps                                                            |
| Lifecycle   | Archive                                    | have    | `habitsStore.ts:290`                                                                     |
|             | Restore                                    | missing | Gap 4                                                                                    |
|             | Start date                                 | missing | `createdAt` only                                                                         |
|             | Challenges                                 | missing | —                                                                                        |
|             | Templates                                  | missing | —                                                                                        |

**What life-os has that the benchmark apps don't:** a skip that is a decision
with a reason; a streak that refuses to guess; numbers with their uncertainty
(Analytics); the habit next to tasks, routines and check-ins in one Up next.
None of the improvements below trades these away.

---

## Ranked list

Impact: how often it touches your day. Effort: S ≈ an hour or two, M ≈ a day,
L ≈ several days. The first five are mostly the bugs above and need no
migration.

| Rank | What                                                       | Impact | Effort | Migration       |
| ---- | ---------------------------------------------------------- | ------ | ------ | --------------- |
| 1    | One "due today" selector everywhere (B1, B2)               | High   | S      | —               |
| 2    | Schedule-honest labels and numbers (B3, B4, B7, B9)        | High   | S      | —               |
| 3    | An honest second number beside the streak (gap 9)          | Medium | S      | —               |
| 4    | Reminders only on due days, and not once done (B6, native) | Medium | S      | —               |
| 5    | Archived list with restore (gap 4)                         | Medium | S      | —               |
| 6    | Milestones, wired                                          | Medium | S      | —               |
| 7    | Edit any past day from the heatmap                         | Medium | S–M    | —               |
| 8    | Measurable habits: amounts, real units, at least / at most | High   | L      | yes             |
| 9    | Reminders that reach the phone (Web Push, shared)          | High   | L      | yes (+ secrets) |
| 10   | Time-of-day sections and a manual order                    | Medium | M      | yes             |
| 11   | Pause / holiday                                            | Medium | M      | yes             |
| 12   | A schedule history, so edits don't rewrite the past (B8)   | Medium | M      | yes             |
| 13   | Quit habits                                                | Medium | M      | yes             |
| 14   | X per month, X in N days, "on pace"                        | Medium | M–L    | yes             |
| 15   | Timed habits (needs 8)                                     | Medium | M      | — (rides on 8)  |
| 16   | Check-in notes                                             | Low    | S–M    | yes             |
| 17   | Start date and challenges                                  | Low    | M      | yes             |
| 18   | Templates                                                  | Low    | S      | —               |
| 19   | App badge                                                  | Low    | S      | —               |
| 20   | Habit stacking with routines                               | —      | —      | after routines  |

### 1. One "due today" selector everywhere

A pure `habitsForDay(habits, date)` in `utils/` returning `{ due, notDue,
handled }` — due by `isHabitDueOn`, archived out, skipped and done split the way
the Dashboard already splits them. The Habits screen, Dashboard, Up next and the
day-strip dots all call it, so they cannot disagree again. The Habits screen
shows the due ones and a collapsed **Not today (2)** section beneath, so
logging a not-due habit stays possible. The header and ring take skips out of
both halves and name them, like the Dashboard ("4 of 6 · 1 skipped"). Tests:
one per cadence on the day it is and isn't due, plus "the Habits screen and the
Dashboard return the same count".

### 2. Schedule-honest labels and numbers

- A `cadenceLabel(habit)` util ("Mon, Wed, Fri", "Every 2 days", "3× a week",
  "The last Sunday") used by the detail subtitle, the reminder line and the
  composer summary.
- **Last 30** reads the Analytics roll-up (`buildHabitRollUp`) — one engine, so
  the detail screen and Analytics give the same rate. "This week" becomes
  `done/due` this week, not `/7`.
- "today" only where it means today; "this week" for weekly progress.
- The demo seeds completions only on due days.

### 3. An honest second number beside the streak

The prompt suggests a Loop-style strength score. **That conflicts with the
analytics plan, which refused one on purpose** (`docs/ANALYTICS-PLAN.md`
§10d, item 21: "a streak-health or consistency score — a composite by another
name"). A score that one miss dents "a bit" is a smoothing constant presented as
a fact about you.

The forgiving-but-honest number already exists: the habit's rate with its range,
from Analytics. Beside the streak: **"26 of 30 scheduled days"**, tap for "consistent
with anywhere from 75% to 95%". One owned miss after a 60-day run reads "Streak
0 · 59 of 60", which is the fair sentence. If you still want a strength score
after seeing that, it should be a decision recorded in the analytics plan, not
a side door.

### 4. Reminders only on due days, and not once done

In `reminderScheduler.ts`, compute the next due occurrences per habit from
`isHabitDueOn` and schedule each as a one-off (`scheduleAt`, already used for
tasks), a week ahead, re-reconciled on every change and on app open. Today's is
dropped once the habit is done or skipped. That fixes the native app now, and it
is the computation Web Push (9) would feed from. Copy: "Read 20 pages, when you're
ready." rather than the streak line.

### 5. Archived list with restore

An **Archived (3)** row at the foot of the Habits screen opening a list; each
row restores with one tap (`update(id, { archived: false })`). History keeps
showing archived habits' past days, greyed. No migration.

### 6. Milestones, wired

Fire `streakMilestone` from the store when a completion takes the current
streak to 7, 30, 66 or 100 — once per milestone per run, so un-ticking and
re-ticking doesn't celebrate twice. A quiet toast with the number, respecting
`useReducedMotion` and the sound setting.

### 7. Edit any past day from the heatmap

Make heatmap cells pressable on the detail screen; a tap opens a small day
sheet (log, take one off, skip, clear) for that date, reusing the store's
date-taking actions (`increment(id, date)`, `logSkip`). Not-due days drawn
distinctly. Extend the heatmap to 26 or 52 weeks behind a toggle.

### 8. Measurable habits

The model decision you asked to see. Two options:

- **A. Values on `completionLog` entries.** Each tap carries an amount; a day's
  total is the sum. It keeps time-of-day for free. But `completedDates` is a
  multiset of taps, and every reader — streak, rates, Analytics, export — counts
  its entries as completions. Either `completedDates` keeps one entry per tap
  (so "500 ml" is one completion toward a target of 2,000 — a unit mismatch
  every reader has to learn) or the two arrays drift apart.
- **B. A per-day amount, with `completedDates` meaning "met".** Add
  `measure?: { kind: 'amount' | 'duration'; target: number; unit: string;
direction: 'atLeast' | 'atMost' }` and `amounts?: Record<date, number>`
  (JSONB). A day reaching the target gets one entry in `completedDates`, so the
  streak, cards, Analytics and export keep working unchanged and count "days
  met". Partial days are visible through `amounts`, which Analytics' new
  all/some/none shape can read with a small change. Count habits stay exactly as they are.

**Recommendation: B**, with the tap times still written to `completionLog` so
"when habits get done" keeps working. Logging: a number pad and two or three
quick-add chips learned from your usual amounts ("+250 ml", "+500 ml").
`atMost` ("under 2 coffees") is met by default and broken by going over, which
is also how quit habits (13) can work.

**One caveat either way.** Habits sync last-write-wins **per row**
(`docs/sync.md`, `lww.ts`). Log water on the phone and the laptop before either
syncs and one write loses — kept in the conflict log, not applied. That's
already true of `completedDates` today. Amounts make it more likely to matter,
so this slice should merge `amounts` and `completionLog` by key (date, and
date + time) instead of taking the whole row. Data model: `measure`, `amounts`
columns. Migration: `0051_habit_measures.sql` (two nullable JSONB columns,
mapper and service changes, LWW convergence test extended).

### 9. Reminders that reach the phone (Web Push)

Nothing exists yet: no push handling in the service worker
(`scripts/inject-pwa.mjs`), no subscriptions table, one unrelated edge function
(`phrase-findings`). As the prompt says, build it once for habits, routines and
tasks:

- `push_subscriptions` table (endpoint, keys, user, device label, created) with
  RLS and pgTAP tests.
- A `send-reminders` edge function, run every 5 minutes by `pg_cron`, sending
  whatever (4)'s computation says is due in that window. The computation moves
  to a shared module the edge function can import, so "what fires when" stays
  in one place.
- A `push` handler and `notificationclick` in the service worker, deep-linking
  to the habit.
- iOS: home-screen PWA only (16.4+), and permission asked from a tap, on a
  settings row that says why.

**Cost:** Web Push is free; Supabase edge functions and `pg_cron` are within the
free tier at this volume. **You'd need to:** generate VAPID keys (`npx web-push
generate-vapid-keys`) and set them as Supabase secrets, and confirm `pg_cron` is
enabled on the project. Migration: `push_subscriptions` plus the cron job.

### 10. Time-of-day sections and a manual order

Sections from the reminder time: Morning, Afternoon, Evening, Anytime (the day
parts already exist; `timeSortKey` maps them). Within a section, a manual order
by drag on touch and with move up/down on desktop and keyboard, following tasks'
`sortIndex`. Data model: `sortIndex?: number` on `Habit`. Migration: one
nullable column.

### 11. Pause / holiday

**Its own range, not a run of excused skips** — written skips would be
indistinguishable from days you set aside one by one, which is exactly the line
Analytics draws. `pauses?: { from, to, reason? }[]` (JSONB). A paused day is
invisible to the streak (like an excused skip), out of every denominator, drawn
as paused on the heatmap, and reported in Analytics as its own category. One
"Pause all habits…" action for holidays and a per-habit one. Migration: one JSONB
column.

### 12. A schedule history

Every cadence change appends `{ from: date, cadence, scheduleDays, … }` to a
`scheduleLog` (JSONB); `isHabitDueOn(habit, date)` reads the entry in force on
that date. Streak, rates, Analytics and export then read the past as it was
scheduled. Same idea as the instrument-change ledger, per habit. Migration: one
JSONB column, backfilled with the current schedule from `createdAt`.

### 13. Quit habits

`kind: 'build' | 'quit'`. A quit habit logs **slips**; the headline is "12 days
since", and best gap is the longest run between slips. Its streak semantics
invert — a day with no slip counts — so it needs its own branch in `streak.ts`
with tests, and Analytics must not read a quit habit's `completedDates` as
successes. Migration: one column.

### 14. X per month, X in N days, "on pace"

New cadences `perMonth` and `rolling` (X in any N days). Both need period logic
in `streak.ts` **and** in Analytics' `buildHabitPeriods` (whole months; rolling
windows are the hard one for a rate). "On pace" is plain arithmetic: "2 of 3
this week, 3 days left". Migration: the cadence check constraint, two fields.

### 15–19, briefly

- **15. Timed habits:** start/stop on the habit, minutes computed from
  timestamps so it survives reloads and backgrounding, written as an amount
  (needs 8).
- **16. Check-in notes:** `notes?: Record<date, string>` (JSONB), shown in the
  day sheet and the history table. Never exported (free text).
- **17. Start date and challenges:** `startDate`, `endDate`, `goal`. Analytics
  must count a habit from its start date, not `createdAt`.
- **18. Templates:** five or six starters in the composer, each with a sensible
  schedule.
- **19. App badge:** `navigator.setAppBadge(remaining)` on an installed PWA.
  Calm only if it counts habits due and not done, and clears at zero; off by
  default.
- **20. Habit stacking:** waits for `docs/elevate/routines.md` (no `habitId` on
  routine steps yet). The habit side: show "done in Morning flow" on the card
  when a step ticked it.

---

## Things that must stay true — checked

As found in the audit, and as they stand after the build.

- **Absent ≠ missed, excused ≠ owned, unknown time ≠ midnight:** held. The one
  exception the audit found — a weekly streak broken by an excused week (B10) —
  was fixed in `e35545d`, and the same rule now covers months and stretches.
  Quit habits say _recorded_ everywhere: an empty day is all the app knows.
- **`currentStreak` stays strict:** held. The forgiving numbers (Last 30 days,
  a challenge's "kept") sit beside it and never redefine it.
- **Skip reasons a closed list; no reason ≠ `other`:** held; nothing added
  touches them.
- **Logging a past day never rewrites other days:** held, and the case the
  audit found broken — editing a schedule (B8) — is item 12. A timer that runs
  past midnight credits the day it began, not the day it stopped.
- **Every surface agrees on due / done / skipped:** held. B1, B2 and B4 were
  item 1: the Habits tab, Dashboard, Up next, History and Analytics all read
  `habitsForDay` and the same periods; start dates, ends, pauses, quit habits
  and span cadences were each added there once, not per surface. Plan still
  shows no habits, so it cannot disagree.
