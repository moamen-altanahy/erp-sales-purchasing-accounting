#!/usr/bin/env bash
# Database backup. Works both with docker compose (production) and against a local Postgres.
set -euo pipefail

STAMP="$(date +%Y%m%d-%H%M%S)"
DIR="${BACKUP_DIR:-./backups}"
DB_USER="${DB_USER:-erp}"
DB_NAME="${DB_NAME:-erp_db}"
DB_PASS="${DB_PASS:-erp_pass}"
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
mkdir -p "$DIR"
FILE="$DIR/erp-$STAMP.dump"

if command -v docker >/dev/null 2>&1 && docker compose ps db >/dev/null 2>&1; then
    docker compose exec -T db pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc > "$FILE"
else
    PGPASSWORD="$DB_PASS" pg_dump -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -Fc > "$FILE"
fi

echo "backup written: $FILE ($(du -h "$FILE" | cut -f1))"
# keep the last 14 days
find "$DIR" -name 'erp-*.dump' -mtime +14 -delete 2>/dev/null || true
