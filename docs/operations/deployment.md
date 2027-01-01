# Deployment

## One server with Docker Compose

You need a Linux server with Docker, a domain pointing to it, and ports 80 and 443 open.

1. Copy `.env.example` to `.env` and set `APP_URL=https://your-domain`, `ENCRYPTION_KEY` and `AUDIT_KEY`.
2. Add two more lines: `POSTGRES_PASSWORD=` with a long random value of letters and digits, and `SITE_ADDRESS=your-domain`.
3. Start it:

```bash
docker compose -f infrastructure/docker/compose.yml --env-file .env up -d --build
```

4. Create the first administrator:

```bash
docker compose -f infrastructure/docker/compose.yml --env-file .env exec api node dist/create-admin.js
```

5. Open `https://your-domain/api/health`. It should answer `{"status":"ok","database":"ok"}`.

Caddy obtains the TLS certificate. PostgreSQL, Redis and images are kept in named volumes. CI starts this same stack on every change, checks that it answers, and runs the backup drill.

## Separate services

The Dockerfile has the targets `migrate`, `api`, `worker` and `web`. Run `migrate` once per release before the others. API and web instances can be scaled out. Use `STORAGE_DRIVER=s3` when there is more than one API instance.

`API_INTERNAL_URL` is fixed when the web image is built. Pass it with `--build-arg` if the API is not at `http://api:4000`.

## Before opening to the public

- [ ] `APP_URL` uses `https:`
- [ ] `TRUST_PROXY` equals the number of proxies in front of the API
- [ ] Email works: reset a password
- [ ] Every administrator has two-step verification and saved recovery codes
- [ ] Backups run daily and one has been restored
- [ ] Privacy policy, terms and refund policy are written, reviewed by a lawyer and published in the CMS
- [ ] Payments work in sandbox mode from start to finish before `PAYMENTS_MODE=production`
- [ ] The server cannot reach your private network

## Updating

Back up first, then pull the new version and run the same `up -d --build` command. Migrations run before the new API starts.
