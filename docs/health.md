# Apple Health

What the watch and the phone record (sleep, steps, heart rate, workouts) reaches
LifeOS without typing anything in.

LifeOS is a web app, and Apple lets only installed apps read Health. So an app
on the phone reads it and posts it here:

```
Apple Watch, or any app that saves to Apple Health
  → Apple Health
  → Health Auto Export        on the phone, about once an hour
  → health-in                 Edge Function: checks the key, reads the export
  → health_days               one row a day
  → Today, Analytics › Your body, the research export
```

An Apple Shortcut was tried first, in December 2026. It works, but one send
carries at most about 99 readings, every type asks for its own permission, and a
type with no reading in the period stops the whole run. That is too fragile to
leave alone.

## Setting it up

Settings › Apple Health in LifeOS has the steps, the address and the key. The
settings that matter in Health Auto Export:

| Setting        | Value           | Why                                                            |
| -------------- | --------------- | -------------------------------------------------------------- |
| Export format  | JSON, version 2 | The format `healthReadings.ts` reads.                          |
| Date range     | Default         | Yesterday and today, so a late watch sync still lands.         |
| Summarize data | On              | One figure a day. Raw readings also work, and are much larger. |
| Time grouping  | Day             |                                                                |

"Since Last Sync" is the one to avoid: with a daily grouping each send would
hold only part of the day, and a day's total here is the largest part received,
not the sum of them.

Metrics and workouts are separate automations. Past months go through each one's
Manual Upload.

## The key

`create_health_key()` makes it and returns it once; only its SHA-256 is stored.
It can add health days to one account. It can't read anything, and no answer
from the function contains stored data. Making another replaces it, and
Disconnect removes it.

The function runs without Supabase's own JWT check, since the phone has no
session. Anything without a known key gets a `401`.

| Status | Meaning                                                      |
| ------ | ------------------------------------------------------------ |
| `200`  | `{ "days": 2, "skipped": ["dietary_water"] }`                |
| `400`  | Not JSON, or not a Health Auto Export file.                  |
| `401`  | No key, or not one LifeOS knows.                             |
| `413`  | Over 20 MB. Send fewer days, or turn on Summarize Data.      |
| `502`  | The database couldn't be reached. Nothing was saved; resend. |

## How a day is read

- **Which day.** The date as the phone's own clock had it. A night belongs to
  the day it ended on, and a stretch of sleep that ends after 18:00 to the next.
- **The phone and the watch count the same walk.** Sent raw, steps are added up
  per source within each hour and the larger source is taken. Sent summarised,
  the figure is the sending app's, which doesn't document how it combines them:
  compare a day with the Health app once.
- **Two records of one night.** The longer is kept whole. Sent as raw stages,
  only the longest sleep of the day counts, so a nap isn't added to the night.
- **Sending a day again** is safe (migration 0073). Totals keep the larger
  figure, averages and weight the newer one, a night is replaced only by one at
  least as long, and a workout is kept once. So a wrong figure that is too high
  is only corrected by deleting the health data and sending it again.
- **Units** become km, kcal, minutes, kg, °C and percent.
- **Names it doesn't know** are listed under Settings › Apple Health as sent and
  not used. To add one: `HealthMetric` in `src/types/index.ts`, `KNOWN` in
  `supabase/functions/_shared/healthReadings.ts`, and a label and group in
  `src/utils/analytics/health.ts`.

## What it does not do

Screen time. Apple gives no app or Shortcut the totals.

Cycle tracking, medications, symptoms and heart rhythm recordings, which the app
can also send, are not read, and nothing about them is stored but the name of a
metric that arrived.

Nothing compares these figures with each other or with a mood. That belongs in
the research export, which has them as `health_*` columns
([why](./ANALYTICS-PLAN.md#why-relationships-are-barred-from-the-app)).

## Deploying

Migration first, then the function, then the app:

```bash
npx supabase db query --linked -f supabase/migrations/0073_health.sql
supabase functions deploy health-in --no-verify-jwt
```
