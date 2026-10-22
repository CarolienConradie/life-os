# The day pack

The e-ink planner works offline. It doesn't sync the whole account. Instead it
holds a **day pack**: one JSON document with the next seven days of what's
due, which it fetches whenever it's online and reads from when it isn't.

The app decides what a day holds. The pack is that answer written down: each
day lists the habits, routines and tasks the phone would show for it, already
resolved and already in order. A device never sees a repeat rule, a schedule,
a pause or a span. It sees the days those land on. So a device holding a pack
can't disagree with the phone about what is due, because it never works that
out for itself.

This page is the contract between the server and a device: how to fetch the
pack, what's in it, and a Raspberry Pi script that reads it.

## Fetching it

```
GET https://<project-ref>.supabase.co/functions/v1/day-pack?tz=Africa/Johannesburg
Authorization: Bearer <access token>
```

- **`tz`** (required) is the device's IANA time zone. "Today", and which day
  something done at 00:30 belongs to, depend on it. The server's own clock is
  UTC, so the server can't guess the zone and won't try. A missing or unknown
  zone gets a `400`.
- **The access token** is an ordinary Supabase Auth session for the account,
  the same kind the app holds. The function reads your rows _as you_, so
  row-level security returns your data and nobody else's. It writes nothing.

| Status | Meaning                                            |
| ------ | -------------------------------------------------- |
| `200`  | The pack.                                          |
| `400`  | `tz` missing or not a time zone.                   |
| `401`  | No token, or one Supabase Auth doesn't accept.     |
| `405`  | Anything but `GET`.                                |
| `502`  | The database couldn't be read. Keep the last pack. |

### Getting a token onto a device

Access tokens last an hour. A device keeps the longer-lived **refresh token**
and trades it for a fresh access token each time it fetches:

1. **Once**, sign in with the account's email and password:
   `POST /auth/v1/token?grant_type=password` with `{"email", "password"}`.
   Keep the `refresh_token` from the reply. Don't keep the password.
2. **Each fetch**: `POST /auth/v1/token?grant_type=refresh_token` with
   `{"refresh_token"}`. The reply has a new `access_token` _and a new
   `refresh_token`_. Save the new one straight away, because the old one is
   used up.

Both calls need the project's anon key in an `apikey` header. That key is
public (it ships in the app), so it's fine on a device. The refresh token is
not public: it is the account, readable and writable. Store it in a file only
you can read (`chmod 600`).

## The format

```jsonc
{
  "version": 1,
  "generatedAt": "2026-10-22T06:45:02.207Z", // an instant, UTC
  "timeZone": "Africa/Johannesburg",
  "today": "2026-10-22",                      // days[0].date
  "habits":   { "<habit id>":   { ... } },    // every habit a day names, once
  "routines": { "<routine id>": { ... } },    // every routine a day names, once
  "days": [ { "date": "2026-10-22", "items": [ ... ], "context": [ ... ] }, ... ]
}
```

`days` always has seven entries, `today` first, one per calendar day. Dates
are `YYYY-MM-DD` on the device's calendar. Clock times are `HH:mm`, 24-hour.
A `time` may instead be a part of the day: `"morning"`, `"afternoon"` or
`"evening"`.

### `habits`

| Field     | Type   | Notes                                                 |
| --------- | ------ | ----------------------------------------------------- |
| `name`    | string |                                                       |
| `icon`    | string | An [Ionicons](https://ionic.io/ionicons) name.        |
| `color`   | string | `#rrggbb`. An e-ink panel can ignore it.              |
| `unit`    | string | Optional. What a count is of: `"glasses"`, `"pages"`. |
| `measure` | object | Optional. `{kind, target, unit}`, see below.          |

`measure` is set for a habit measured in an amount (2,000 ml, 30 minutes)
rather than counted in taps. `kind` is `"amount"` or `"minutes"`, and
`target` is the day's target in `unit`.

### `routines`

| Field   | Type   | Notes                                                                   |
| ------- | ------ | ----------------------------------------------------------------------- |
| `name`  | string |                                                                         |
| `type`  | string | `"morning"`, `"workday"`, `"evening"`, `"weekend"`, or one of your own. |
| `steps` | array  | **Every** step, in order. A day says which ones it asks for.            |

Each step: `id`, `title`, and when set: `emoji`, `time`, `minutes`,
`optional: true` (shown, never asked for), `essential: true` (kept on a rough
day), `note`, and `habit: {id, amount?}`. That last one is the habit a tick of
the step counts toward, and for a measured habit what one tick is worth.

### `days[].items`

A day's habits, routines and tasks in one list, **in the order to show
them**. It's the phone's Up next order: overdue tasks first, then
everything with a time (earliest first), then the rest (routines, tasks,
habits). Every item has `kind` and `id`.

Unlike Up next, a day lists what's already finished too, marked as such, so a
device can show the whole day with its ticks.

**`kind: "habit"`**: a habit due that day.

| Field    | Notes                                                      |
| -------- | ---------------------------------------------------------- |
| `time`   | Optional. Its reminder time.                               |
| `status` | `"open"`, `"done"`, or `"skipped"` (set aside on purpose). |
| `count`  | Completions so far in the period holding this day.         |
| `target` | Completions owed in that period.                           |
| `span`   | Optional. `{start, end}`, see below.                       |
| `amount` | Measured habits only: logged that day, in `measure.unit`.  |

For most habits the period is the day. A habit owed across a span ("3 times a
week") has a `span` instead: the week, month or stretch of days holding this
day. Its `count` and `target` are across the span, and it's listed on every
day of it.

Habits being quit, paused, archived, not begun yet or finished aren't due, so
they aren't listed.

**`kind: "routine"`**: a routine due that day.

| Field       | Notes                                                      |
| ----------- | ---------------------------------------------------------- |
| `time`      | Optional. When it starts, or when it did start, if it has. |
| `status`    | What became of it that day, see below.                     |
| `steps`     | The day's step ids, in order. Some steps skip some days.   |
| `done`      | Optional. Step ids ticked that day.                        |
| `skipped`   | Optional. Step ids skipped that day.                       |
| `insteadOf` | Optional. The routine this one runs in place of that day.  |

`status` is `"notStarted"`, `"inProgress"`, `"done"`, `"skipped"`,
`"stopped"` (ended early on purpose) or `"replaced"` (another routine ran in
its place).

**`kind: "task"`**: a task due or planned that day.

| Field        | Notes                                                                                    |
| ------------ | ---------------------------------------------------------------------------------------- |
| `title`      | As it reads that day. An occurrence edited on its own reads as edited.                   |
| `time`       | Optional.                                                                                |
| `occurrence` | Which occurrence this is. For a repeat, the date it's for. Cite it when you tick it off. |
| `done`       | `true` if finished (for today: finished today).                                          |
| `overdue`    | Optional, `true`. Only on today: it was due on `occurrence`, an earlier day.             |
| `planned`    | Optional, `true`. On this day because it was planned for it, not because it's due.       |
| `priority`   | `"none"`, `"low"`, `"medium"`, `"high"`.                                                 |
| `minutes`    | Optional. Its estimate.                                                                  |

An occurrence set aside for a day isn't listed on it.

### `days[].context`

Day-context entries for that date: `[{kind, note?}]`, where `kind` is one of
`illness`, `travel`, `deadline`, `social`, `conflict`, `holiday`,
`good_event`, `other`.

### Versions

`version` changes only when a device that reads this version would misread
the next one: a field renamed, removed, or changed in meaning. A new field
is not a new version, so ignore fields you don't know. If `version` isn't one
you were written for, show the last pack you understood and say an update is
needed.

## A sample

From a seeded test account on Thursday 22 October 2026. Two of the seven days
are shown, and the ids are shortened (real ones are UUIDs).

```json
{
  "version": 1,
  "generatedAt": "2026-10-22T06:45:02.207Z",
  "timeZone": "Africa/Johannesburg",
  "today": "2026-10-22",
  "habits": {
    "h-water": {
      "name": "Drink water",
      "icon": "water-outline",
      "color": "#7E9B8A",
      "unit": "glasses"
    },
    "h-read": { "name": "Read", "icon": "book-outline", "color": "#7E9B8A" },
    "h-meditate": { "name": "Meditate", "icon": "leaf-outline", "color": "#7E9B8A" }
  },
  "routines": {
    "r-morning": {
      "name": "Morning",
      "type": "morning",
      "steps": [
        { "id": "s1", "title": "Glass of water", "time": "06:30", "habit": { "id": "h-water" } },
        { "id": "s2", "title": "Stretch", "emoji": "🧘", "minutes": 5 },
        { "id": "s3", "title": "Journal", "essential": true },
        { "id": "s4", "title": "Walk", "optional": true }
      ]
    },
    "r-weekend": {
      "name": "Weekend reset",
      "type": "weekend",
      "steps": [
        { "id": "w1", "title": "Laundry" },
        { "id": "w2", "title": "Plan the week" }
      ]
    }
  },
  "days": [
    {
      "date": "2026-10-22",
      "items": [
        {
          "kind": "task",
          "id": "t-rent",
          "title": "Pay rent",
          "occurrence": "2026-10-20",
          "done": false,
          "overdue": true,
          "priority": "high"
        },
        {
          "kind": "routine",
          "id": "r-morning",
          "time": "06:10",
          "status": "inProgress",
          "steps": ["s1", "s2", "s3", "s4"],
          "done": ["s1"]
        },
        {
          "kind": "habit",
          "id": "h-water",
          "time": "08:00",
          "status": "open",
          "count": 2,
          "target": 8
        },
        {
          "kind": "task",
          "id": "t-standup",
          "title": "Team standup",
          "time": "09:00",
          "occurrence": "2026-10-22",
          "done": true,
          "priority": "medium",
          "minutes": 15
        },
        {
          "kind": "habit",
          "id": "h-meditate",
          "time": "evening",
          "status": "open",
          "count": 0,
          "target": 1
        },
        {
          "kind": "task",
          "id": "t-plants",
          "title": "Water plants",
          "occurrence": "2026-10-22",
          "done": false,
          "priority": "medium"
        },
        {
          "kind": "task",
          "id": "t-report",
          "title": "Submit report",
          "occurrence": "2026-10-30",
          "done": false,
          "planned": true,
          "priority": "medium"
        },
        {
          "kind": "habit",
          "id": "h-read",
          "status": "open",
          "count": 2,
          "target": 3,
          "span": { "start": "2026-10-19", "end": "2026-10-25" }
        }
      ],
      "context": []
    },
    {
      "date": "2026-10-24",
      "items": [
        {
          "kind": "routine",
          "id": "r-morning",
          "time": "06:30",
          "status": "notStarted",
          "steps": ["s1", "s2", "s4"]
        },
        {
          "kind": "habit",
          "id": "h-water",
          "time": "08:00",
          "status": "open",
          "count": 0,
          "target": 8
        },
        {
          "kind": "routine",
          "id": "r-weekend",
          "time": "10:00",
          "status": "notStarted",
          "steps": ["w1", "w2"]
        },
        {
          "kind": "task",
          "id": "t-mom",
          "title": "Call mom",
          "time": "18:00",
          "occurrence": "2026-10-24",
          "done": false,
          "priority": "medium"
        },
        {
          "kind": "habit",
          "id": "h-meditate",
          "time": "evening",
          "status": "skipped",
          "count": 0,
          "target": 1
        },
        {
          "kind": "habit",
          "id": "h-read",
          "status": "open",
          "count": 2,
          "target": 3,
          "span": { "start": "2026-10-19", "end": "2026-10-25" }
        }
      ],
      "context": [{ "kind": "travel", "note": "Cape Town" }]
    }
  ]
}
```

A few things to notice. The morning routine started at 06:10, so today shows
it there rather than at its planned 06:30. Saturday's morning leaves out
"Journal", a weekday-only step. Rent was due on Tuesday and is still open, so
it leads today. "Read" is owed three times a week, so it's on every day of the
week with 2 of 3 done.

## Reading it on the device

- **Find the day by date.** Look up the device's own date in `days`. That's
  today's list, even if the pack was fetched yesterday. If the date is past
  the last day, the pack is stale: show the last day you have and say it needs
  a sync.
- **Show `items` in the order given.** Don't sort them yourself.
- **Don't work anything out.** If you're tempted to read a schedule, it's
  missing from the pack. Ask for it to be added instead.
- **Refresh often** while online, say every 15 minutes, and soon after
  midnight. A fresh pack has whatever the phone did since.
- **Offline, past midnight:** a one-off task from an earlier day that's still
  not done is what the phone now shows as overdue. Show it at the top until
  the next sync puts it there for you.
- **To tick something off**, the ids you need are all in the pack: a habit's
  `id`; a routine's `id` and the step's `id`; a task's `id` and its
  `occurrence`. Sending ticks back (the device's tap log) is the next piece,
  and it will cite exactly these.

## A Raspberry Pi script

This fetches the pack, keeps a copy for when the network is down, and prints
today's list. It uses only Python's standard library, so it runs on a fresh
Raspberry Pi OS. Drawing the lines on the Waveshare panel comes next. The
`lines` list at the end is what you'd draw.

```python
#!/usr/bin/env python3
"""Fetch the LifeOS day pack and print today's list.

    export LIFEOS_URL=https://<project-ref>.supabase.co
    export LIFEOS_ANON_KEY=<the anon key, as in the app>
    python3 daypack.py login you@example.com   # once
    python3 daypack.py                         # whenever
"""
import getpass
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path

URL = os.environ["LIFEOS_URL"].rstrip("/")
ANON_KEY = os.environ["LIFEOS_ANON_KEY"]
TZ = os.environ.get("LIFEOS_TZ", "Africa/Johannesburg")
HOME = Path.home() / ".lifeos"
TOKEN_FILE = HOME / "refresh_token"
PACK_FILE = HOME / "pack.json"
FORMAT_VERSION = 1


def request(method, path, body=None, token=None):
    headers = {"apikey": ANON_KEY, "Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(URL + path, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=20) as res:
        return json.load(res)


def save_refresh_token(session):
    HOME.mkdir(mode=0o700, parents=True, exist_ok=True)
    TOKEN_FILE.write_text(session["refresh_token"])
    TOKEN_FILE.chmod(0o600)


def login(email):
    password = getpass.getpass(f"Password for {email}: ")
    session = request("POST", "/auth/v1/token?grant_type=password",
                      {"email": email, "password": password})
    save_refresh_token(session)
    print("Signed in. The password isn't stored.")


def access_token():
    # Each refresh token works once: save the new one before anything else.
    session = request("POST", "/auth/v1/token?grant_type=refresh_token",
                      {"refresh_token": TOKEN_FILE.read_text().strip()})
    save_refresh_token(session)
    return session["access_token"]


def fetch_pack():
    pack = request("GET", f"/functions/v1/day-pack?tz={TZ}", token=access_token())
    PACK_FILE.write_text(json.dumps(pack))
    return pack


def load_pack():
    try:
        return fetch_pack(), "fresh"
    except (urllib.error.URLError, OSError) as err:
        if not PACK_FILE.exists():
            sys.exit(f"No connection and no saved pack yet ({err}).")
        return json.loads(PACK_FILE.read_text()), "offline"


def label(item, pack):
    if item["kind"] == "habit":
        name = pack["habits"][item["id"]]["name"]
        tick = {"done": "[x]", "skipped": "[-]"}.get(item["status"], "[ ]")
        return f"{tick} {name} {item['count']}/{item['target']}"
    if item["kind"] == "routine":
        routine = pack["routines"][item["id"]]
        done = len(item.get("done", []))
        tick = "[x]" if item["status"] == "done" else "[ ]"
        return f"{tick} {routine['name']} {done}/{len(item['steps'])}"
    tick = "[x]" if item["done"] else "[ ]"
    late = " (overdue)" if item.get("overdue") else ""
    return f"{tick} {item['title']}{late}"


def main():
    if sys.argv[1:2] == ["login"]:
        return login(sys.argv[2])
    pack, how = load_pack()
    if pack.get("version") != FORMAT_VERSION:
        sys.exit(f"Pack version {pack.get('version')}: this script needs an update.")
    today = date.today().isoformat()
    day = next((d for d in pack["days"] if d["date"] == today), None)
    if day is None:
        day = pack["days"][-1]
        how = "stale: needs a sync"

    lines = [f"{day['date']}  ({how}, made {pack['generatedAt'][:16]}Z)"]
    lines += [f"  * {c['kind']}: {c.get('note', '')}" for c in day["context"]]
    for item in day["items"]:
        lines.append(f"{item.get('time', ''):>9}  {label(item, pack)}")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
```

Run against the sample above on 22 October, it prints:

```
2026-10-22  (fresh, made 2026-10-22T06:45Z)
            [ ] Pay rent (overdue)
    06:10  [ ] Morning 1/4
    08:00  [ ] Drink water 2/8
    09:00  [x] Team standup
  evening  [ ] Meditate 0/1
           [ ] Water plants
           [ ] Submit report
           [ ] Read 2/3
```

Set the Pi's own time zone to match `LIFEOS_TZ` (`sudo raspi-config` →
Localisation), so `date.today()` and the pack agree about the date.

## How it stays in step with the app

This part is for working on the app, not the device.

- **The function runs the app's own code.** `supabase/functions/day-pack`
  imports `src/features/today/dayPack.ts`, which reads each day with the
  same functions every screen uses: `habitsForDay`, `routineDayState`,
  `tasksOnDay` (the Plan tab's reading of a day) and Up next's ordering
  (`compareAgendaItems`). The rows go through `src/services/mappers.ts`.
  Nothing is copied. A change to a rule changes the pack at the next deploy.
- **Those files are loaded by Deno**, which takes an import exactly as
  written. So everything the function loads imports with the extension
  (`'./date.ts'`, `'@/utils/habitDay.ts'`), and `@/` paths resolve through
  `supabase/functions/day-pack/deno.json`. Metro and Jest take the same paths
  happily. If you add an import to one of these files without its `.ts`,
  `src/services/dayPackHandler.test.ts` fails and names the file. Add the
  extension and it passes.
- **Time zones.** The app reads a timestamp's day from the device clock
  (`localDayOf`). An Edge Function is on UTC and can't change it, so the
  handler rewrites every timestamp in the rows as the device's wall-clock time
  before any rule sees it (`supabase/functions/_shared/wallClock.ts`).
  Something ticked at 00:30 in Johannesburg is filed under that day, as it is
  on the phone.
- **Tests.** `src/features/today/dayPack.test.ts` covers the reading of each
  day, including a check that today's open items match Up next item for item.
  `src/services/dayPackHandler.test.ts` covers the request handling, the time
  zone rewrite, and the import rule above.

### Running it locally

`supabase functions serve` needs a local stack with the edge runtime. The
repo doesn't keep one, so make a throwaway one, like `scripts/db-test.sh`
does. Give it a workdir whose `supabase/config.toml` has
`[edge_runtime] enabled = true`, and copies of this repo's `supabase/functions`
and `src` side by side, as they are here. Then `supabase start`, apply
`supabase/schema.sql` and the migrations, create a user, and
`supabase functions serve`.

### Deploying

```bash
supabase functions deploy day-pack
```

It needs no secrets and no migration, and JWT verification stays on. Until it's
deployed, nothing calls it and the app is unchanged.
