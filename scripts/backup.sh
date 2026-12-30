#!/usr/bin/env bash
#
# LumoGo backup: PostgreSQL dump + platform settings + file metadata.
#
#   ./scripts/backup.sh /mnt/backups
#
# Restore:
#   gunzip -c <backup>.sql.gz | psql "$DATABASE_URL"
#   psql "$DATABASE_URL" -c "\dt"   # integrity check
#
# Recommended: keep at least one copy outside the primary disk
# (e.g. S3: aws s3 cp /mnt/backups/... s3://lumogo-backups/).
set -euo pipefail

BACKUP_ROOT="${1:-./backups}"
STAMP="$(date +%Y-%m-%d_%H%M%S)"
DEST="$BACKUP_ROOT/$STAMP"
KEEP=7

mkdir -p "$DEST"

if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL is required" >&2
  exit 1
fi

echo "→ dumping database"
pg_dump "$DATABASE_URL" | gzip -9 > "$DEST/database.sql.gz"

echo "→ exporting platform settings"
psql "$DATABASE_URL" -At -c "select json_agg(t) from platform_settings t" > "$DEST/settings.json"

echo "→ exporting file metadata (order_items delivery pointers)"
psql "$DATABASE_URL" -At -c "select coalesce(json_agg(t),'[]'::json) from order_items t where delivery_file_url is not null" > "$DEST/file-metadata.json"

echo "→ verifying integrity"
gzip -t "$DEST/database.sql.gz"
psql "$DATABASE_URL" -At -c "select 1" > /dev/null

echo "→ pruning old backups (keep $KEEP)"
ls -1dt "$BACKUP_ROOT"/*/ 2>/dev/null | tail -n +"$((KEEP + 1))" | xargs -r rm -rf

echo "✅ backup complete: $DEST"
