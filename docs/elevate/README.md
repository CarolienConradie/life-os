# Elevate

One prompt per system. Each one aims to bring that system up to the level of
a dedicated app while keeping what makes life-os different. Each prompt stands
on its own: start a fresh Claude Code session and paste it in, or say "Read
`docs/elevate/<file>.md` and follow it".

| Prompt                       | Benchmark                        | Its biggest finding                                                                       |
| ---------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------- |
| [habits.md](./habits.md)     | Streaks, Loop, Habitify, Atoms   | The Habits screen lists habits on days they aren't due; a "30 min" habit means 30 taps    |
| [routines.md](./routines.md) | Routinery, Tiimo, Structured     | The player has no step timer; routine steps can't count toward habits                     |
| [tasks.md](./tasks.md)       | Microsoft To Do, Todoist, Things | Natural-language quick add exists but can't be reached on the phone; no subtasks or lists |

Every prompt starts with an audit that writes `docs/elevate/<system>-audit.md`,
then stops so you can pick what gets built.

## Before you start

- **Commit or park the analytics work in progress first.** The habits and
  routines prompts touch neighbouring files.
- **Run one at a time.** All three touch `reminderScheduler.ts`, `agenda.ts`,
  `types/index.ts`, `mappers.ts` and the migration numbering. Two at once will
  collide.
- **Suggested order:** habits → routines → tasks. Habits has the most visible
  bugs, routines builds the habit-linked steps on top of it, and tasks is the
  largest scope.
- **Reminders on the phone (Web Push) are shared work.** Whichever prompt gets
  there first builds it for all three systems; the others build on it. None of
  them works on the PWA today.
