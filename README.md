# Search-it

**See who is really behind a web address before you trust it.**

Search-it checks a domain against live sources and shows the evidence: registration, DNS, certificate, hosting, page details, look-alike names and security lists. Every result says what was checked, when, and what could not be verified. It never claims that a site is safe.

![A verification report](docs/screenshots/public/03-verification-report.jpg)

[Walkthrough video](docs/video/search-it-walkthrough.webm) · [Screenshots](docs/screenshots/README.md) · [Documentation](docs/README.md) · [Release notes](CHANGELOG.md) · [Engineering report](docs/engineering-report.md)

## What it does

| For | Features |
|---|---|
| Everyone | Domain checks, search, directory of owners with proven control, assistant, articles |
| Account holders | History, scheduled monitoring, alerts, proof of domain control, data export |
| Businesses | Bulk checks, API keys, invoices |
| Staff | CRM, CMS with review and versions, marketing calendar, billing operations, analytics, reviews |
| Security staff | Events, incidents, tamper-evident audit log, integration status |

It runs on the web, on Windows, macOS and Linux (Tauri), and on Android and iOS (Expo).

## Status

Version 0.1.0. What needs you before a public launch:

| Area | State |
|---|---|
| Domain checks | Work now, with no keys needed for DNS, RDAP, TLS, page, Cloudflare and Quad9 checks |
| AI (Claude) | Built. Needs `ANTHROPIC_API_KEY`. Rule-based answers are used until then |
| Email | Built. Needs an SMTP service |
| Card, Apple Pay, M-Pesa, PayPal, bank transfer | Built, and tested only with stand-in provider replies. Each needs your merchant account and a full sandbox test |
| Payoneer | Not available: its checkout is open only to approved merchants |
| Social posting | Not built. Staff publish by hand and record the address |
| Paid plans | No price is set until you choose one |
| App stores and signed installers | Need your developer accounts and certificates |
| Legal pages | Not written. Have a lawyer prepare them |

## Start it locally

You need Node.js 22.18 or newer and pnpm 10. Docker is not required.

```bash
pnpm install
cp .env.example .env      # then set ENCRYPTION_KEY and AUDIT_KEY
pnpm build
pnpm db:local             # in its own terminal
pnpm db:migrate && pnpm db:seed
pnpm dev:api              # in its own terminal
pnpm dev:worker           # in its own terminal
pnpm dev:web              # in its own terminal, then open http://localhost:3000
```

The [installation guide](docs/development/installation.md) has each step in full. For a server, see [deployment](docs/operations/deployment.md).

## How it is built

TypeScript monorepo: Next.js, NestJS, PostgreSQL with Prisma, BullMQ, Tauri and Expo. One API holds every rule; all apps use it. Fixed rules decide each result, and AI only explains it. See the [architecture](docs/architecture/overview.md) and [methodology](docs/architecture/verification-methodology.md).

```
apps/       web, api, desktop, mobile
packages/   contracts, shared, database, ui
services/   domain-intelligence, ai, workers
tests/      unit, component, integration, browser
infrastructure/  Docker, backup, local database
docs/       guides for users, staff, developers and operators
```

## Security

Report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md).

## Licence

The owner has not chosen a licence yet. Until then, all rights are reserved.
