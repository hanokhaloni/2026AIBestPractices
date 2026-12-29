#!/usr/bin/env bash
# Proves that a backup can be restored: backs up one database, restores it into a new
# one, compares the row counts, and removes the copy. The source is only read.
# Usage: DATABASE_URL=postgres://... ops/restore-drill.sh
set -euo pipefail
source_url=${DATABASE_URL:?is required}
copy="restore_drill_$(date +%s)"
copy_url=$(sed -E "s#/[^/?]+(\?|\$)#/$copy\1#" <<<"$source_url")
backup=$(mktemp)

psql "$source_url" --quiet --command "CREATE DATABASE $copy"
trap 'rm -f "$backup"; psql "$source_url" --quiet --command "DROP DATABASE $copy"' EXIT

started=$SECONDS
pg_dump "$source_url" --format=custom --file="$backup"
pg_restore --dbname="$copy_url" --no-owner --exit-on-error "$backup"

for table in projects project_members decisions audit_events outbox schema_migrations; do
  query="SELECT count(*) FROM $table"
  before=$(psql "$source_url" --tuples-only --no-align --command "$query")
  after=$(psql "$copy_url" --tuples-only --no-align --command "$query")
  if [ "$before" != "$after" ]; then
    echo "FAILED: $table has $before rows, the copy has $after"
    exit 1
  fi
  echo "ok: $table ($after rows)"
done
echo "Backup and restore took $((SECONDS - started)) seconds"
