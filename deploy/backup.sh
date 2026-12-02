#!/bin/bash
# Save a copy of the database to deploy/backups/  (run before big changes,
# and before your AWS free plan ends).   Usage:  bash deploy/backup.sh
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p deploy/backups
FILE="deploy/backups/promptcraft-$(date +%Y-%m-%d_%H%M).sql.gz"
docker compose -f docker-compose.prod.yml --env-file deploy/.env exec -T db \
    pg_dump -U promptcraft promptcraft | gzip > "$FILE"
echo "Saved $FILE ($(du -h "$FILE" | cut -f1))"
echo "Download it to your laptop with:  scp -i YOUR_KEY.pem ubuntu@SERVER_IP:~/promptcraft/$FILE ."
