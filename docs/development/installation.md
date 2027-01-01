# Installation

## Requirements

- Node.js 22.18 or newer and pnpm 10
- PostgreSQL 15 or newer, or the bundled local server (no Docker needed)
- For desktop builds: Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)
- For Android or iOS builds: Android SDK with JDK 17, or Xcode on a Mac

## Steps

```bash
git clone https://github.com/antonyarunga8-hub/Search-it-.git
cd Search-it-
pnpm install
cp .env.example .env
```

Generate `ENCRYPTION_KEY` and `AUDIT_KEY`. Run this twice and paste each result into `.env`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Keep both keys backed up. Losing `ENCRYPTION_KEY` makes stored two-step secrets unreadable. Changing `AUDIT_KEY` makes the existing audit log fail verification.

```bash
pnpm build
pnpm db:local        # leave running in its own terminal; skip if you use your own PostgreSQL
pnpm db:migrate
pnpm db:seed
```

The seed loads plans without prices, article drafts awaiting review, and the marketing plan. It creates no customers, checks, payments or statistics.

Start the three processes, each in its own terminal:

```bash
pnpm dev:api
pnpm dev:worker
pnpm dev:web
```

Open http://localhost:3000.

## First administrator

```bash
pnpm --filter @search-it/api run admin:create
```

The command asks for an email, name and password. Sign in, open **Settings**, and turn on two-step verification. The staff area stays closed until you do.
