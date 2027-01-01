"""
Generates supabase/tests/rls.test.sql — the pgTAP suite for access control.

Run after adding or removing a public table:
    python3 supabase/tests/generate_rls_tests.py

The suite itself fails if a public table exists that this file does not cover,
so a forgotten regeneration shows up as a red test, not a silent gap.
"""

from pathlib import Path

A = '11111111-1111-4111-8111-111111111111'
B = '22222222-2222-4222-8222-222222222222'

# Tables the app reads and writes: owner-scoped, DML granted to `authenticated`.
# Value: the NOT NULL columns without defaults, and values for them.
SYNCED = {
    'tasks': ('title', "'t'"),
    'habits': ('name', "'h'"),
    'routines': ('name', "'r'"),
    'morning_entries': ('date', "'2026-09-15'"),
    'reflections': ('date', "'2026-09-15'"),
    'mood_check_ins': ('date, mood', "'2026-09-15', 3"),
    'daily_state_checkins': ('event_date, slot', "'2026-09-15', 'morning'"),
    'ritual_skips': ('date, ritual', "'2026-09-15', 'morning'"),
    'day_context': ('date', "'2026-09-15'"),
    # What the app knows about a date apart from its content: whether it was
    # opened that day, and whether the person said there was nothing to log.
    'app_days': ('date', "'2026-09-15'"),
    # Written by the health-in function; the app reads it, and can clear it.
    'health_days': ('date', "'2026-09-15'"),
    # Not a domain slice: the record of an edit last-write-wins discarded, so
    # another device can offer it back. Same owner rules as everything else —
    # it holds what the user typed.
    'sync_conflicts': (
        'id, entity, record_id, losing_patch, losing_edited_at, winning_updated_at',
        "gen_random_uuid(), 'tasks', 'r1', '{}'::jsonb, '2026-09-15', '2026-09-16'",
    ),
}
# Tables the app used to write. Kept (with their rows) but closed to writes.
RETIRED = {
    'core_values': ('name', "'v'"),
    'goals': ('title', "'g'"),
    'wellness_checkins': ('date, mood, energy, stress', "'2026-09-15', 5, 5, 5"),
    'period_entries': ('start_date', "'2026-09-15'"),
    'journal_entries': ('date', "'2026-09-15'"),
}
# Owned by the user and written by the app, but never streamed: what a device
# needs for push (migration 0058) has no business on another device's socket.
PRIVATE = {
    'push_subscriptions': ('endpoint, p256dh, auth', "'https://push.test/2026-09-15', 'k', 'a'"),
    'push_plan': ('id, fire_at, title', "'r-2026-09-15', '2026-09-15T09:00:00Z', 't'"),
    # How the app itself is used — screens and a few named taps, never content
    # (migration 0071). Sent in batches; no other device needs to hear of a tap.
    'ui_events': (
        'occurred_at, kind, name, device',
        "'2026-09-15T09:00:00Z', 'tap', 'habit.tick', 'web-touch'",
    ),
    # The hash of the key a phone sends health data with (migration 0073).
    'health_keys': ('key_hash', "'2026-09-15'"),
}
# Server-only: no policies, no grants to anon or authenticated.
SERVER_ONLY = ['phrasing_usage']
REALTIME = list(SYNCED)

ALL_OWNER_TABLES = {**SYNCED, **RETIRED, **PRIVATE}
ALL_TABLES = sorted([*ALL_OWNER_TABLES, 'profiles', *SERVER_ONLY])


def next_day(values: str) -> str:
    return values.replace('2026-09-15', '2026-09-16')


def claims(uid: str | None) -> str:
    if uid is None:
        return "set local role anon; set local request.jwt.claims to '{\"role\":\"anon\"}';"
    return (
        'set local role authenticated; '
        f"set local request.jwt.claims to '{{\"sub\":\"{uid}\",\"role\":\"authenticated\"}}';"
    )


tests: list[str] = []
body: list[str] = []


def t(line: str) -> None:
    tests.append(line)
    body.append(line)


def q(items: list[str]) -> str:
    return ', '.join(f"'{i}'" for i in items)


# ── What the migrations actually grant (checked before anything is widened) ──
body.append('-- Privileges exactly as the migrations leave them.')
t(
    "select set_eq($$select tablename::text from pg_tables where schemaname = 'public'$$, "
    f"ARRAY[{q(ALL_TABLES)}], 'every public table is covered by this suite — regenerate it after adding one');"
)
t(
    "select is_empty($$select tablename from pg_tables where schemaname = 'public' and not rowsecurity$$, "
    "'row-level security is enabled on every public table');"
)
for table in [*SYNCED, *PRIVATE, 'profiles']:
    t(
        f"select ok(has_table_privilege('authenticated', 'public.{table}', 'SELECT, INSERT, UPDATE, DELETE'), "
        f"'{table}: signed-in users have the privileges the app needs');"
    )
for table in ALL_TABLES:
    t(
        f"select ok(not has_table_privilege('anon', 'public.{table}', 'SELECT') "
        f"and not has_table_privilege('anon', 'public.{table}', 'INSERT'), "
        f"'{table}: the anon key has no table access at all');"
    )
for table in RETIRED:
    t(
        f"select ok(not has_table_privilege('authenticated', 'public.{table}', 'INSERT') "
        f"and not has_table_privilege('authenticated', 'public.{table}', 'UPDATE'), "
        f"'{table}: retired, so closed to writes');"
    )
t(
    "select ok(not has_table_privilege('authenticated', 'public.phrasing_usage', 'SELECT'), "
    "'phrasing_usage: not readable by users');"
)
t(
    "select ok(not has_function_privilege('authenticated', 'public.claim_phrasing_request(uuid, int)', 'EXECUTE') "
    "and not has_function_privilege('anon', 'public.claim_phrasing_request(uuid, int)', 'EXECUTE'), "
    "'claim_phrasing_request: only the server may count a request');"
)
for fn in ['claim_due_pushes(int)', 'check_send_reminders_token(text)']:
    t(
        f"select ok(not has_function_privilege('authenticated', 'public.{fn}', 'EXECUTE') "
        f"and not has_function_privilege('anon', 'public.{fn}', 'EXECUTE'), "
        f"'{fn.split('(')[0]}: only the push sender may call it');"
    )
t(
    "select ok(not has_function_privilege('authenticated', 'public.record_health_days(uuid, jsonb, text[])', 'EXECUTE') "
    "and not has_function_privilege('anon', 'public.record_health_days(uuid, jsonb, text[])', 'EXECUTE'), "
    "'record_health_days: only the health-in function may call it');"
)
for fn in [
    'replace_push_plan(jsonb)',
    'save_push_subscription(text, text, text, text)',
    'create_health_key()',
]:
    t(
        f"select ok(has_function_privilege('authenticated', 'public.{fn}', 'EXECUTE') "
        f"and not has_function_privilege('anon', 'public.{fn}', 'EXECUTE'), "
        f"'{fn.split('(')[0]}: signed-in users, not the anon key');"
    )
t(
    "select set_eq($$select tablename::text from pg_publication_tables where pubname = 'supabase_realtime' "
    "and schemaname = 'public'$$, "
    f"ARRAY[{q(REALTIME)}], 'realtime streams exactly the tables the app subscribes to');"
)
for table in REALTIME:
    t(
        f"select is((select relreplident::text from pg_class where oid = 'public.{table}'::regclass), 'f', "
        f"'{table}: replica identity full, so a DELETE carries its owner');"
    )

# ── Row-level security on its own ────────────────────────────────────────────
# Widen privileges to the worst case, so every denial below is RLS, not a
# missing GRANT. Rolled back with everything else.
body.append('')
body.append('-- Worst case from here on: full table privileges for anon and authenticated.')
body.append('grant select, insert, update, delete on all tables in schema public to anon, authenticated;')
t(
    "select is_empty($$select t.tablename from pg_tables t where t.schemaname = 'public' and t.tablename <> "
    "'phrasing_usage' and not exists (select 1 from pg_policies p where p.schemaname = 'public' and "
    "p.tablename = t.tablename)$$, 'every user-facing table has a policy');"
)
t(
    "select is_empty($$select tablename || '.' || policyname from pg_policies where schemaname = 'public' "
    "and (qual ilike '%true%' or with_check ilike '%true%')$$, 'no policy is unconditionally true');"
)

for table in sorted(ALL_OWNER_TABLES):
    cols, vals = ALL_OWNER_TABLES[table]
    cols2, vals2 = cols, next_day(vals)
    body.append('')
    body.append(f'-- {table}')
    body.append(claims(A))
    t(f"select isnt_empty($$select 1 from public.{table} where user_id = '{A}'$$, '{table}: the owner can read their row');")
    t(
        f"select results_eq($$with u as (update public.{table} set user_id = user_id where user_id = '{A}' "
        f"returning 1) select count(*)::int from u$$, $$values (1)$$, '{table}: the owner can update their row');"
    )
    body.append('reset role;')
    body.append(claims(B))
    t(f"select is_empty($$select 1 from public.{table} where user_id = '{A}'$$, '{table}: another user cannot read it');")
    t(
        f"select results_eq($$with u as (update public.{table} set user_id = user_id where user_id = '{A}' "
        f"returning 1) select count(*)::int from u$$, $$values (0)$$, '{table}: another user cannot update it');"
    )
    t(
        f"select results_eq($$with d as (delete from public.{table} where user_id = '{A}' returning 1) "
        f"select count(*)::int from d$$, $$values (0)$$, '{table}: another user cannot delete it');"
    )
    t(
        f"select throws_ok($$insert into public.{table} (user_id, {cols2}) values ('{A}', {vals2})$$, "
        f"'42501', null, '{table}: another user cannot insert a row in the owner''s name');"
    )
    t(
        f"select lives_ok($$insert into public.{table} (user_id, {cols2}) values ('{B}', {vals2})$$, "
        f"'{table}: that user can insert their own row');"
    )
    t(
        f"select throws_ok($$update public.{table} set user_id = '{A}' where user_id = '{B}'$$, "
        f"'42501', null, '{table}: a user cannot hand a row to someone else');"
    )
    body.append('reset role;')
    body.append(claims(None))
    t(f"select is_empty($$select 1 from public.{table}$$, '{table}: anon reads nothing');")
    t(
        f"select throws_ok($$insert into public.{table} (user_id, {cols}) values ('{A}', {vals})$$, "
        f"'42501', null, '{table}: anon cannot insert');"
    )
    body.append('reset role;')

body.append('')
body.append('-- replace_push_plan replaces the caller\'s own plan, and nobody else\'s')
plan_item = (
    "jsonb_build_array(jsonb_build_object('id', 'x', 'fire_at', now() + interval '1 day', "
    "'title', 't', 'badge', 3))"
)
body.append(claims(A))
t(f"select lives_ok($$select public.replace_push_plan({plan_item})$$, 'push_plan: a user uploads a plan');")
t(
    f"select results_eq($$select id from public.push_plan where user_id = '{A}'$$, $$values ('x')$$, "
    "'push_plan: the upload replaced what was unsent');"
)
t(
    f"select results_eq($$select badge from public.push_plan where user_id = '{A}'$$, $$values (3)$$, "
    "'push_plan: the icon count travels with the reminder');"
)
body.append('reset role;')
body.append(claims(B))
t("select lives_ok($$select public.replace_push_plan('[]'::jsonb)$$, 'push_plan: another user clears theirs');")
body.append('reset role;')
body.append(claims(A))
t(
    f"select results_eq($$select count(*)::int from public.push_plan where user_id = '{A}'$$, "
    "$$values (1)$$, 'push_plan: clearing one plan leaves the other alone');"
)
body.append('reset role;')

body.append('')
body.append('-- claim_due_pushes: what is due goes once; what is stale is dropped, not sent late')
body.append(
    "insert into public.push_plan (user_id, id, fire_at, title, badge) values "
    f"('{A}', 'due', now() - interval '1 minute', 't', 2), "
    f"('{A}', 'stale', now() - interval '30 minutes', 't', null), "
    f"('{A}', 'later', now() + interval '1 hour', 't', null);"
)
body.append('set local role service_role;')
t(
    "select results_eq($$select id, badge from public.claim_due_pushes(500)$$, $$values ('due', 2)$$, "
    "'claim_due_pushes: claims what has come due, with its icon count');"
)
t(
    "select is_empty($$select id from public.claim_due_pushes(500)$$, "
    "'claim_due_pushes: and never the same one twice');"
)
body.append('reset role;')
t(
    f"select is_empty($$select 1 from public.push_plan where user_id = '{A}' and id = 'stale'$$, "
    "'claim_due_pushes: a reminder fifteen minutes late is dropped');"
)
t(
    f"select results_eq($$select sent_at is null from public.push_plan where user_id = '{A}' and id = 'later'$$, "
    "$$values (true)$$, 'claim_due_pushes: what is not yet due waits');"
)

body.append('')
body.append('-- profiles are keyed by id')
body.append(claims(A))
t(f"select isnt_empty($$select 1 from public.profiles where id = '{A}'$$, 'profiles: a user reads their own profile');")
body.append('reset role;')
body.append(claims(B))
t(f"select is_empty($$select 1 from public.profiles where id = '{A}'$$, 'profiles: not someone else''s');")
t(
    f"select results_eq($$with u as (update public.profiles set display_name = 'x' where id = '{A}' returning 1) "
    "select count(*)::int from u$$, $$values (0)$$, 'profiles: cannot update someone else''s');"
)
t(
    f"select throws_ok($$update public.profiles set id = '{A}' where id = '{B}'$$, null, null, "
    "'profiles: cannot re-key their own profile to someone else');"
)
body.append('reset role;')
body.append(claims(None))
t("select is_empty($$select 1 from public.profiles$$, 'profiles: anon reads nothing');")
t("select is_empty($$select 1 from public.phrasing_usage$$, 'phrasing_usage: RLS with no policies — anon reads nothing');")
body.append('reset role;')

seed = [
    f"insert into auth.users (id, email, aud, role, instance_id) values "
    f"('{A}', 'a@rls.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'), "
    f"('{B}', 'b@rls.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');",
    f"insert into public.profiles (id, email) values ('{A}', 'a@rls.test'), ('{B}', 'b@rls.test');",
    *[
        f"insert into public.{table} (user_id, {cols}) values ('{A}', {vals});"
        for table, (cols, vals) in sorted(ALL_OWNER_TABLES.items())
    ],
]

header = """-- GENERATED by supabase/tests/generate_rls_tests.py — edit that, not this.
--
-- Access control for every public table: what the migrations grant, what
-- realtime publishes, and — with privileges widened to the worst case — that
-- row-level security alone keeps each row to its owner. Run with
-- scripts/db-test.sh (CI: .github/workflows/db.yml)."""

sql = [
    header,
    'begin;',
    'create extension if not exists pgtap with schema extensions;',
    f'select plan({len(tests)});',
    '',
    '-- Two users, and one row per table owned by the first.',
    *seed,
    '',
    *body,
    '',
    'select * from finish();',
    'rollback;',
]

out = Path(__file__).with_name('rls.test.sql')
out.write_text('\n'.join(sql) + '\n')
print(f'{out}: {len(tests)} tests')
