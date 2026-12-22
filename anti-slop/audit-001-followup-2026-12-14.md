# Audit 001 follow-up (2026-12-14, partial)

Status: the fixes are in the working tree and nothing is committed. The usage limit cut this session off before the full click-through and the Delivery Gate report, so this follow-up is not a PASS.

## Outcome per finding

| #     | Outcome         | Note                                                                                                                                                                                                                                     |
| ----- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Fixed           | All 156 em dash strings in `src/` rewritten. Lone empty-value markers are now an en dash (`–`). The export notes and the data-science fixture were changed together.                                                                     |
| 2–5   | Fixed           | Contrast tokens adjusted; text moved off `textFaint`; `colors.test.ts` now checks every ground and the soft fills.                                                                                                                       |
| 6     | Fixed           | `CommandPalette` outline restored. The real cause was wider: `App.tsx` injected `input:focus{outline:none!important}`. It now uses the same `:focus-visible` rule as `scripts/pwaHtml.mjs`. Checked in the demo build: a 2px ring shows. |
| 7–9   | Fixed           | Inputs, swatches and picker backdrops named or hidden.                                                                                                                                                                                   |
| 10    | Fixed           | `IconButton` is 44×44.                                                                                                                                                                                                                   |
| 11    | Fixed           | Both showcase pages have a `<main>`.                                                                                                                                                                                                     |
| 12    | Fixed           | README, CONTRIBUTING, DEMO and showcase copy have no em dashes (the perf-budget script output changed to match DEMO).                                                                                                                    |
| 13    | Fixed           | "Explore demo" is now "See it with sample data".                                                                                                                                                                                         |
| 14    | Fixed           | All 16 placeholder-only inputs now have a label.                                                                                                                                                                                         |
| 15    | Fixed           | 149 banner comment lines in `src/`, `scripts/` and `supabase/functions` are now plain one-line comments. Migrations were left alone.                                                                                                     |
| 16    | Not changed     | Long comments carry real reasons; trimming them is file-by-file work, not a sweep.                                                                                                                                                       |
| 17    | Fixed           | 22 dead functions removed with their tests.                                                                                                                                                                                              |
| 18    | Wrong, reverted | The four `knip.json` ignores are still needed (app.json plugins, the optional Sentry import, jsdom).                                                                                                                                     |
| 19–21 | Fixed           | Finished docs deleted (they remain in git history at `ed03860`). The ANALYTICS-PLAN note is corrected. README now links the analytics plan, pipeline and day pack.                                                                       |

## Found during verification (new)

- 22. Fixed: `SectionHeader` "All" and "+" had no role, and their targets were 18–24px. They are now buttons with names and 44px targets.
- 23. Fixed: the Habits day strip cells had no role or name. They are now tabs, named like "Today, 14 Dec, 2 of 10 done".
- 24. Fixed: 21 pressables had no `accessibilityRole`. Single-choice pickers are now radios.
- 25. Partly fixed: react-native-web 0.21 ignores `accessibilityState`. 46 matching `aria-*` props were added. Still open:
  - three conditional uses (ForestPlot, TaskRow, RoutinePlayerScreen);
  - `Chip` now has both `aria-selected` and `aria-pressed`; it should keep only `aria-pressed`.

## Still to do

- Rebuild the demo and finish the click-through: habit sheets, Analytics, light theme, mobile width.
- Write the Delivery Gate report.
- Deploy `phrase-findings` by hand so its prompt change ("no dashes between clauses") takes effect.

## Checks run

typecheck, lint (0 warnings), format:check, knip and jest all ran clean: 200 suites, 2,121 tests. Coverage is 62.5% of `src` statements; README and DEMO quote these numbers.
