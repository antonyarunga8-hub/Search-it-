#!/usr/bin/env bash
# Writes a compressed PostgreSQL backup with a checksum, and removes backups older than KEEP_DAYS.
# Usage: DATABASE_URL=... BACKUP_DIR=/backups ./backup.sh
set -euo pipefail
: "${DATABASE_URL:?set DATABASE_URL}"; dir="${BACKUP_DIR:-./backups}"; keep="${KEEP_DAYS:-30}"
mkdir -p "$dir"; umask 077
file="$dir/search-it-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --format=custom --no-owner --file="$file.part" "$DATABASE_URL"
pg_restore --list "$file.part" > /dev/null
mv "$file.part" "$file"
(cd "$dir" && sha256sum "$(basename "$file")" > "$(basename "$file").sha256")
find "$dir" -name 'search-it-*.dump*' -mtime "+$keep" -delete
echo "$file"
