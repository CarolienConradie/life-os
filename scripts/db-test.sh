#!/usr/bin/env bash
# Database tests: build the schema the way the README says (schema.sql, then
# every migration in order), then run the pgTAP suite in supabase/tests.
#
#   scripts/db-test.sh                      # starts a throwaway local stack (Docker)
#   LIFEOS_DB_URL=postgresql://… scripts/db-test.sh   # use a database you already run
#
# Needs the Supabase CLI and psql. Never touches the linked production project.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
stack="$root/supabase/tests/stack"
started=""

if [[ -z "${LIFEOS_DB_URL:-}" ]]; then
  # stdout is the stack's status (local demo keys); progress and errors go to stderr.
  supabase --workdir "$stack" start \
    -x realtime,storage-api,imgproxy,kong,mailpit,postgrest,postgres-meta,studio,edge-runtime,logflare,vector,supavisor \
    >/dev/null
  started=1
  LIFEOS_DB_URL="$(supabase --workdir "$stack" status -o env 2>/dev/null | sed -n 's/^DB_URL="\(.*\)"$/\1/p')"
fi
trap '[[ -n "$started" ]] && supabase --workdir "$stack" stop --no-backup >/dev/null' EXIT

apply() {
  psql "$LIFEOS_DB_URL" -v ON_ERROR_STOP=1 -q -f "$1"
}

echo "▸ schema.sql"
apply "$root/supabase/schema.sql"
for migration in "$root"/supabase/migrations/*.sql; do
  echo "▸ $(basename "$migration")"
  apply "$migration"
done

# The README promises every migration can be run again safely. Hold it to that.
echo "▸ re-applying every migration"
for migration in "$root"/supabase/migrations/*.sql; do
  apply "$migration"
done

if [[ -n "$started" ]]; then
  supabase --workdir "$stack" test db --local "$root/supabase/tests"
else
  # The CLI insists on TLS for a URL; a local Postgres has none to offer.
  url="$LIFEOS_DB_URL"
  [[ "$url" == *sslmode=* ]] || url="$url$([[ "$url" == *\?* ]] && echo '&' || echo '?')sslmode=disable"
  supabase --workdir "$stack" test db --db-url "$url" "$root/supabase/tests"
fi
