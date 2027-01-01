# Architecture

One API owns every rule. The web, desktop and mobile apps are clients of it, and a worker runs scheduled jobs.

```mermaid
flowchart LR
  subgraph Clients
    W[Web: Next.js]
    D[Desktop: Tauri]
    M[Mobile: Expo]
    K[API key client]
  end
  W -->|cookie, same origin| A
  D -->|bearer token| A
  M -->|bearer token| A
  K -->|API key| A
  A[API: NestJS] --> P[(PostgreSQL)]
  J[Worker: BullMQ] --> P
  A --> Q[(Redis, or BullMQ on PostgreSQL)]
  J --> Q
  A --> S[(Object storage: local or S3)]
  A --> E[Domain engine]
  J --> E
  E -->|pinned DNS, public addresses only| N[DNS, RDAP, websites, reputation sources]
  A --> C[Claude, optional]
  A <--> X[Payment providers, optional]
```

## Repository

| Path | Purpose |
|---|---|
| `apps/web` | Public site, user area (`/app`) and staff area (`/admin`) |
| `apps/desktop` | Tauri shell. Reuses the web components and keeps the session in the operating system's credential store |
| `apps/mobile` | Expo app for Android and iOS: checks, reports, monitoring, alerts, assistant, account |
| `apps/api` | Every business rule, permission, payment and audit record |
| `services/domain-intelligence` | The verification engine and its guarded network client |
| `services/ai` | AI provider interface, grounding, rule-based fallbacks |
| `services/workers` | Queue, scheduled jobs, email |
| `packages/contracts` | Request schemas, permissions, plans and types shared by every app |
| `packages/shared` | Domain normalisation, look-alike detection, risk rules, CSV, help text |
| `packages/database` | Prisma schema, migrations, audit chain, seed data |
| `packages/ui` | Design tokens |

## One check, start to finish

```mermaid
sequenceDiagram
  actor U as Person
  participant A as API
  participant E as Engine
  participant S as Live sources
  participant D as Database
  U->>A: POST /api/verify
  A->>A: Normalise input, apply limits
  alt A report less than 15 minutes old exists
    A-->>U: That report, marked as cached
  else
    A->>E: verifyDomain (one run shared by simultaneous requests)
    E->>S: DNS, RDAP, TLS, page, reputation
    S-->>E: Answers or failures
    E->>E: Fixed rules set the result
    E-->>A: Report with source and time for every check
    A->>D: Store the report
    A-->>U: Report
  end
```

## Decisions

- **The result comes from fixed rules, never from AI.** AI text is written after the result and cannot change it. See [methodology](verification-methodology.md).
- **One origin.** The web server forwards `/api/*` to the API, so the session cookie stays first-party.
- **Redis is optional.** Without `REDIS_URL`, BullMQ uses its PostgreSQL backend. Rate limits are counted in PostgreSQL, so they hold across several API instances.
- **Money changes state in one place.** `BillingService.settle` locks the payment row and compares amount and currency with the invoice.
- **Published content is a fixed revision.** Editing a live article creates a draft; visitors keep seeing the published version.

## Scheduled jobs

| Job | Runs every | Does |
|---|---|---|
| `MONITORS` | 5 min | Re-checks domains that are due and raises alerts |
| `PUBLISH` | 1 min | Publishes approved content at its scheduled time |
| `FOLLOW_UPS` | 5 min | Reminds staff about due follow-ups |
| `BILLING` | 1 h | Creates renewal invoices and ends unpaid plans |
| `CLAIMS` | 24 h | Re-checks domain ownership records |
| `AUDIT_CHECK` | 24 h | Verifies the audit log chain |
| `RETENTION` | 24 h | Deletes records past their retention period |
| `PROBES` | 10 min | Checks that connected services answer |
