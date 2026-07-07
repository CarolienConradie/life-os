# LifeOS

A personal operating system for intentional living — tasks, habits, routines,
wellness check-ins, reflections and quiet life analytics, in one calm,
considered space.

Built with **Expo + React Native + TypeScript**, **React Navigation**,
**Zustand**, **Supabase**, **React Hook Form** and **Zod**, with local
offline-first caching throughout.

---

Built on **Expo SDK 54** (React 19, React Native 0.81) — compatible with the
current Expo Go from the App Store / Play Store.

## Requirements

- **Node 20.19.4+** (Node 20 LTS or newer). Older Node will not run Expo SDK 54
  tooling.
- iOS Simulator / Android Emulator, or the **Expo Go** app on a physical device.

```bash
node --version   # must be >= 20.19.4
```

## Getting started

```bash
cd planner-app
npm install
cp .env.example .env      # then add your Supabase credentials (optional)
npm start                 # press i (iOS), a (Android), or scan the QR in Expo Go
```

The app runs **without a backend** in a local-first "demo" mode — every store
caches to the device, so you can explore the full interface immediately. Connect
Supabase to enable real accounts and cross-device sync.

### Useful scripts

| Script              | What it does                       |
| ------------------- | ---------------------------------- |
| `npm start`         | Start the Expo dev server          |
| `npm run ios`       | Open in the iOS Simulator          |
| `npm run android`   | Open in the Android Emulator       |
| `npm run typecheck` | `tsc --noEmit` across the project  |

---

## Supabase setup

1. Create a project at [supabase.com](https://supabase.com).
2. Open the **SQL editor** and run [`supabase/schema.sql`](supabase/schema.sql).
   This creates the base tables (`profiles`, `tasks`, `habits`, `routines`,
   `wellness_checkins`, `reflections`), an `updated_at` trigger, and
   **row-level security** scoping every row to its owner.
3. Apply the migrations in `supabase/migrations/` **in numeric order**. Each
   file is safe to run repeatedly — they use `if not exists` / `add column if
   not exists`. The latest is `0013_session_additions.sql`, which adds the
   task-reminder / custom-recurrence, habit-goal-link, nth-weekday cadence,
   routine skip marker, medication inventory, and shopping-section columns
   used by this codebase.
4. Copy your project URL and anon key (**Settings → API**) into `.env`:

   ```
   EXPO_PUBLIC_SUPABASE_URL=https://your-ref.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-public-key
   ```

The anon key is safe to ship in the client — all access is gated by RLS.

### Cross-device sync

Once the URL + anon key are in place and you sign in on both devices with the
same account, every store hydrates from Supabase on load and writes optimistic
updates back in the background. If you don't configure Supabase, the app works
fully offline as a local-first personal instance — no data leaves the device.

Note: `shopping_lists`, `shopping_items`, `medications`, `medication_logs`, and
`mood_checkins` are still client-only in this codebase. Their tables ship in
the migrations but the services layer doesn't sync them yet — add matching
service methods (mirroring `tasksService`) if you want those synced too.

---

## Architecture

```
src/
├─ components/   Reusable design-system primitives (Text, Card, Button, Input,
│                ProgressRing, Chip, Checkbox, SegmentedControl, …)
├─ screens/      The 11 screens (Splash, Welcome, Auth, Onboarding, Dashboard,
│                Tasks, Habits, Routines, Wellness, Reflection, Profile, Settings)
├─ features/     Feature-specific composites (TaskRow/Composer, HabitCard/Composer,
│                RoutineCard/Composer)
├─ navigation/   Root switch + Auth / App stacks + bottom tabs
├─ store/        Zustand stores (auth, tasks, habits, routines, wellness,
│                reflection, settings) — local-first with background sync
├─ services/     Supabase client, auth, per-entity data services, offline cache,
│                row ⇄ domain mappers
├─ hooks/        useTheme (theming), useBootstrap (data load), useDailyOverview
├─ utils/        Dates, ids, streak math, Zod schemas, RHF resolver, haptics
├─ types/        Domain models + database row shapes
└─ constants/    Theme tokens, colours, options, reflection prompts, config
```

### Key ideas

- **Local-first.** Every store paints from an AsyncStorage cache on launch, then
  reconciles with Supabase in the background. Mutations apply optimistically, so
  the UI stays instant and works fully offline.
- **Auth drives navigation.** `RootNavigator` renders Splash → Auth → Onboarding
  → App purely from auth state, so sign-in, sign-out and token expiry re-route
  automatically.
- **One design system.** A single theme (light + dark) flows through
  `useTheme()`; components never hard-code colour or spacing.
- **Typed boundaries.** Snake_case DB rows are mapped to camelCase domain models
  in `services/mappers.ts`, so the UI only ever sees clean domain types.

### Habit reminders

Habit reminders use **local notifications** (`expo-notifications`) — each habit
owns one scheduled notification keyed by a stable id, so scheduling is
idempotent. Permissions are requested only when you enable a reminder, and all
scheduling is best-effort (it fails silently if denied). Note: local
notifications are limited in **Expo Go** (especially Android); use a development
build for full reminder support.

---

## Design direction

Calm, premium, intentional. A warm paper background, near-black ink, soft
shadows, generous spacing, and a single sage accent used only to signal meaning.
Reflective moments use a serif face to feel editorial rather than utilitarian.
