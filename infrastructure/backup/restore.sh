#!/usr/bin/env bash
# Restores a backup into an EMPTY database. Refuses to touch a database that already has tables.
# Usage: RESTORE_URL=postgresql://... ./restore.sh path/to/file.dump
set -euo pipefail
: "${RESTORE_URL:?set RESTORE_URL}"; file="${1:?give the backup file}"
if [ -f "$file.sha256" ]; then (cd "$(dirname "$file")" && sha256sum --check --quiet "$(basename "$file").sha256"); fi
n=$(psql "$RESTORE_URL" -Atc "select count(*) from information_schema.tables where table_schema = 'public'")
[ "$n" = "0" ] || { echo "The target database is not empty. Nothing was changed." >&2; exit 1; }
pg_restore --exit-on-error --no-owner --dbname="$RESTORE_URL" "$file"
echo "Restored. Start the worker, then open Admin > Audit trail and choose Verify the chain."
