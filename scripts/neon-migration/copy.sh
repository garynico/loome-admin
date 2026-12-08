#!/bin/sh
# Copies Sampit's database from Supabase to Neon: tables, data and the
# package-session function. It REPLACES everything in Neon's tables, so it
# is only for the move itself, never once Neon is the live database.
#
# Run from the project folder (needs SUPABASE_DB_URL and
# DATABASE_URL_UNPOOLED in .env.local, and Docker running):
#   docker run --rm --env-file .env.local -e REPLACE_NEON_DATA=yes \
#     -v "<project folder>/scripts/neon-migration:/work" postgres:17-alpine sh /work/copy.sh
#
# Customer data only ever sits inside the temporary container, which is
# deleted when the command ends.
set -eu

if [ "${REPLACE_NEON_DATA:-}" != "yes" ]; then
  echo "Refusing to run: this replaces all data in Neon. Pass -e REPLACE_NEON_DATA=yes." >&2
  exit 1
fi
: "${SUPABASE_DB_URL:?SUPABASE_DB_URL is missing from .env.local}"
: "${DATABASE_URL_UNPOOLED:?DATABASE_URL_UNPOOLED is missing from .env.local}"
NEON="$DATABASE_URL_UNPOOLED"
case "$NEON" in *-pooler*) echo "DATABASE_URL_UNPOOLED must be Neon's direct (non-pooler) address" >&2; exit 1;; esac

echo "1/5 Reading Supabase..."
(
  . /work/pgenv.sh
  pg_dump -n public --no-owner --no-privileges -f /tmp/dump.sql
  psql -X -At -q -v ON_ERROR_STOP=1 -f /work/checksums.sql > /tmp/supabase.sums
)
# Neon already has the public schema.
sed -i -e '/^CREATE SCHEMA public;$/d' -e '/^COMMENT ON SCHEMA public /d' /tmp/dump.sql

echo "2/5 Clearing Neon's tables..."
psql "$NEON" -X -q -v ON_ERROR_STOP=1 <<'SQL'
drop table if exists public.bookings, public.customer_packages, public.packages, public.customers, public.services cascade;
drop function if exists public.adjust_package_sessions(uuid, integer);
-- Same clock as Supabase, so times read the same.
do $$ begin execute format('alter database %I set timezone to %L', current_database(), 'UTC'); end $$;
SQL

echo "3/5 Writing to Neon (all or nothing)..."
psql "$NEON" -X -q -v ON_ERROR_STOP=1 --single-transaction -f /tmp/dump.sql

echo "4/5 Sorting names the English way, like Supabase did..."
psql "$NEON" -X -q -v ON_ERROR_STOP=1 <<'SQL'
alter table public.customers alter column name type text collate "en-US-x-icu";
alter table public.services alter column name type text collate "en-US-x-icu";
alter table public.packages alter column name type text collate "en-US-x-icu";
analyze;
SQL

echo "5/5 Checking every row arrived unchanged..."
psql "$NEON" -X -At -q -v ON_ERROR_STOP=1 -f /work/checksums.sql > /tmp/neon.sums
if cmp -s /tmp/supabase.sums /tmp/neon.sums; then
  echo "OK - Neon matches Supabase exactly:"
  cut -d' ' -f1,2 /tmp/neon.sums | sed 's/^/   /'
else
  echo "MISMATCH between Supabase and Neon:" >&2
  diff /tmp/supabase.sums /tmp/neon.sums >&2 || true
  exit 1
fi
