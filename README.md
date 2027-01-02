![Search-it. See who is really behind a web address before you trust it.](assets/brand/repository-banner.png)

Search-it checks a web address against live sources and shows the evidence: who registered it and when, where it is hosted, whether its certificate is valid, whether its name imitates a brand, and whether security services list it. Every result names its sources, its time and its gaps.

**It never says that a site is safe.** No scan can prove that.

[Screenshots](docs/visual-documentation/README.md) · [Video](docs/video/README.md) · [Documentation](docs/README.md) · [Status](#status) · [Start it locally](#start-it-locally)

![Report for wikipedia.org with its result, sources and time](docs/screenshots/featured/03-domain-verification.jpg)

## Why it exists

Fake shops, banks and government pages copy a real site and change one detail of the address. A padlock does not help, because fake sites have one too. Most tools answer with a single score and do not say how they got it.

Search-it is for the moment before you pay, sign in or share your details. The aim is that anyone can see who an address really leads to, and judge the evidence for themselves.

## Screens

These are pictures of the running application with live results. There are [more](assets/screenshots/SCREENSHOT-INDEX.md), including the Windows app.

| Check an address | Understand a warning |
|---|---|
| ![A long link with the real domain marked](docs/screenshots/featured/02-search.jpg) | ![High-risk result for a public test domain, with the reason](docs/screenshots/featured/04-intelligence-report.jpg) |
| **Dashboard** | **Monitoring** |
| ![User dashboard with recent checks](docs/screenshots/featured/05-user-dashboard.jpg) | ![Domains checked on a schedule](docs/screenshots/featured/06-security-monitoring.jpg) |
| **Home page** | **Staff area** |
| ![Home page with the address field](docs/screenshots/featured/01-homepage.jpg) | ![Staff overview](docs/screenshots/featured/07-admin-dashboard.jpg) |

## What it does

| For | Features |
|---|---|
| Everyone | Domain checks, search, directory of owners with proven control, help assistant |
| Account holders | History, scheduled monitoring, alerts, proof of domain control, data export |
| Businesses | Bulk checks, API keys, invoices |
| Staff | CRM, CMS with review and versions, marketing calendar, billing operations, analytics, reviews |
| Security staff | Events, incidents, audit log that reveals tampering, integration status |

## Status

Version 0.1.0. It is built and tested, and **it is not running in public yet**.

| Area | State |
|---|---|
| Domain checks | Work now. DNS, RDAP, TLS, page, Cloudflare and Quad9 checks need no keys |
| More reputation sources | Built. Google Safe Browsing, VirusTotal and URLhaus need keys |
| AI (Claude) | Built, not connected. Needs `ANTHROPIC_API_KEY`. Until then, fixed rules write the explanations |
| Email | Built, not connected. Needs an SMTP service |
| Card, Apple Pay, M-Pesa, PayPal, bank transfer | Built, not connected. Tested only with stand-in provider replies. Each needs a merchant account and a full sandbox test |
| Payoneer | Not available: its checkout is open only to approved merchants |
| Social posting | Not built. Staff publish by hand and record the address |
| Paid plans | No price is set |
| App stores and signed installers | Need developer accounts and certificates |
| Legal pages | Not written. Have a lawyer prepare them |

**Planned, not started:** connecting the services above, a public deployment, an independent security test and a screen-reader test.

## How a result is made

Four questions stay separate: **registration**, **technical**, **identity** and **reputation**. Fixed rules, in a fixed order, turn the answers into one of four results: High risk, Take care, Not enough evidence, or No warnings found. A source that does not answer can never improve a result.

Limits: new scam sites may not be listed yet, owners' names are usually hidden, and a valid certificate proves encryption, not honesty. Proving control of a domain is a separate fact and does not change its result. Read the [methodology](docs/architecture/verification-methodology.md).

**AI** can only explain a finished report. It must cite a check for every statement, and it cannot set a result or mark a site as verified. Drafts for staff wait for a person's approval. Spending stops at a monthly limit.

## Architecture

One API holds every rule. All apps use it, and a worker runs scheduled jobs.

```mermaid
flowchart LR
  W[Web: Next.js] --> A[API: NestJS]
  D[Desktop: Tauri] --> A
  M[Mobile: Expo] --> A
  A --> P[(PostgreSQL)]
  J[Worker: BullMQ] --> P
  A & J --> E[Domain engine]
  E --> N[DNS, registries, websites, security services]
  A -.->|optional| C[Claude, email, payments]
```

| Part | Built with |
|---|---|
| Web | Next.js 16, React 19 |
| API | NestJS 12, Zod, OpenAPI |
| Database | PostgreSQL, Prisma 7 |
| Jobs | BullMQ on Redis or PostgreSQL |
| Desktop | Tauri 2 for Windows, macOS and Linux |
| Mobile | Expo 58 for Android and iOS |
| Tests | Vitest, Playwright, axe |

```
apps/            web, api, desktop, mobile
packages/        contracts, shared, database, ui
services/        domain-intelligence, ai, workers
tests/           unit, component, integration, browser, captures
infrastructure/  Docker, backup, local database
assets/          brand files and the screenshot library
docs/            guides for users, staff, developers and operators
```

More: [architecture](docs/architecture/overview.md) and [workflow diagrams](docs/visual-documentation/workflows.md).

## Start it locally

You need Node.js 22.18 or newer and pnpm 10. Docker is not required. The desktop app also needs [Rust and the Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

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

The [installation guide](docs/development/installation.md) has each step in full.

| Part | Guide |
|---|---|
| Settings | [Environment variables](docs/development/environment.md). Locally, only two keys need a value |
| API and worker | [Backend](docs/development/backend.md) |
| Website | [Frontend](docs/development/frontend.md) |
| Desktop and mobile | [Desktop](docs/user-guides/desktop-installation.md), [mobile](docs/user-guides/mobile-installation.md) |
| Database | [Schema, migrations and seed](docs/development/database.md) |
| API reference | [Guide](docs/api/README.md) and [OpenAPI file](docs/api/openapi.json). A running API serves it at `/api/docs` |
| Tests | [Testing](docs/development/testing.md) |
| A server | [Deployment](docs/operations/deployment.md), [backup](docs/operations/backup-and-recovery.md) |
| Problems | [Troubleshooting](docs/operations/troubleshooting.md) |

Before a pull request:

```bash
pnpm build && pnpm lint && pnpm typecheck && pnpm test && pnpm secrets:scan
```

## Accounts and security

- Passwords are hashed with a slow algorithm. Two-step verification is available to everyone and required for staff.
- The website uses a first-party cookie; the apps keep their session in the system's credential store.
- Seven roles carry fixed permissions. Staff actions go to an audit log whose entries are chained, so tampering shows.
- The checker connects only to public addresses and treats every website as hostile.
- Card numbers never reach Search-it.

No independent security test has been done. See the [security architecture](docs/security/architecture.md) and [threat model](docs/security/threat-model.md).

**Found a vulnerability?** Report it privately, as [SECURITY.md](SECURITY.md) explains. Do not open an issue.

## Staff tools and payments

CRM contacts come only from real sign-ups, messages and approved imports. Content needs review before it is published. Campaigns, budgets and mass email need approval, and the system never buys advertising. Payments stay in test mode until the owner changes it, and a payment counts only when the provider, or finance staff for a bank transfer, confirms it.

## Guides

| For | Read |
|---|---|
| People checking websites | [User manual](docs/user-guides/user-manual.md), [plans and billing](docs/user-guides/plans-and-billing.md) |
| Staff | [Administrator manual](docs/admin-guides/administrator-manual.md), [CRM](docs/admin-guides/crm.md), [content](docs/admin-guides/cms.md), [marketing](docs/admin-guides/marketing.md), [billing](docs/admin-guides/billing.md) |
| Anyone using the logo | [Brand guidelines](assets/brand/brand-guidelines.md) |

## Contribute and get in touch

Read [CONTRIBUTING.md](CONTRIBUTING.md) first. For questions and bugs, [open an issue](https://github.com/antonyarunga8-hub/Search-it-/issues). There is no support address yet.

## Licence

No licence has been chosen. Until the owner chooses one, all rights are reserved.
