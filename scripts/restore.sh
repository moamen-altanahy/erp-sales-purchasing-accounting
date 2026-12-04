#!/usr/bin/env bash
# Restore a backup made by scripts/backup.sh. This OVERWRITES the current database.
set -euo pipefail

FILE="${1:-}"
if [ -z "$FILE" ] || [ ! -f "$FILE" ]; then
    echo "usage: $0 <backup-file.dump>"
    exit 1
fi

DB_USER="${DB_USER:-erp}"
DB_NAME="${DB_NAME:-erp_db}"
DB_PASS="${DB_PASS:-erp_pass}"
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"

read -r -p "This deletes the current data in $DB_NAME. Type YES to continue: " answer
[ "$answer" = "YES" ] || { echo "aborted"; exit 1; }

if command -v docker >/dev/null 2>&1 && docker compose ps db >/dev/null 2>&1; then
    docker compose exec -T db pg_restore -U "$DB_USER" -d "$DB_NAME" --clean --if-exists --no-owner < "$FILE"
else
    PGPASSWORD="$DB_PASS" pg_restore -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" --clean --if-exists --no-owner < "$FILE"
fi

echo "restore finished from $FILE"
