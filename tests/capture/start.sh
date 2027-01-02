#!/usr/bin/env bash
# Starts a new, empty installation for a capture: database, API and, with "web", the website.
set -euo pipefail
export LOCAL_PG_PORT=55432 DATABASE_URL=postgresql://searchit:searchit-local@localhost:55432/searchit APP_URL=http://localhost:3000
export ENCRYPTION_KEY="$(openssl rand -base64 32)" AUDIT_KEY="$(openssl rand -base64 32)"
printf '%s\n' "DATABASE_URL=$DATABASE_URL" "APP_URL=$APP_URL" "ENCRYPTION_KEY=$ENCRYPTION_KEY" "AUDIT_KEY=$AUDIT_KEY" >> "$GITHUB_ENV"
nohup node infrastructure/local-postgres.mjs > db.log 2>&1 &
for i in $(seq 90); do grep -q ready db.log && break; sleep 1; done; grep ready db.log || { echo "::error::$(tail -c 600 db.log | tr '\n' ' ')"; exit 1; }
pnpm db:migrate > migrate.log 2>&1 && pnpm db:seed >> migrate.log 2>&1 || { echo "::error::$(tail -c 600 migrate.log | tr '\n' ' ')"; exit 1; }
nohup pnpm dev:api > api.log 2>&1 &
[ "${1:-}" = web ] && { nohup pnpm --filter @search-it/web start > web.log 2>&1 & }
port=$([ "${1:-}" = web ] && echo 3000 || echo "${PORT:-4000}")
for i in $(seq 90); do curl -fsS "http://localhost:$port/api/health" && exit 0; sleep 1; done
echo "::error::The API did not start. $(tail -c 600 api.log | tr '\n' ' ')"; exit 1
