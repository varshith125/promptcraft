#!/bin/bash
# Start or update PromptCraft on the server.
# Run from anywhere:  bash deploy/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f deploy/.env ]; then
    echo "deploy/.env is missing. Run:  cp deploy/.env.example deploy/.env  and fill it in."
    exit 1
fi
if grep -q "change-me" deploy/.env; then
    echo "deploy/.env still has 'change-me' values. Set POSTGRES_PASSWORD and SECRET_KEY first."
    exit 1
fi

echo "==> Getting the latest code"
git pull --ff-only || echo "(git pull skipped)"

echo "==> Building and starting the containers (first time takes a few minutes)"
docker compose -f docker-compose.prod.yml --env-file deploy/.env up -d --build

echo "==> Removing old images to save disk space"
docker image prune -f >/dev/null

docker compose -f docker-compose.prod.yml --env-file deploy/.env ps
DOMAIN=$(grep '^DOMAIN=' deploy/.env | cut -d= -f2)
echo
echo "PromptCraft is starting at: https://${DOMAIN}"
echo "(the HTTPS certificate can take up to a minute the first time)"
