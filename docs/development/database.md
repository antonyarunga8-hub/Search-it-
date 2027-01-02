# Database

PostgreSQL with Prisma 7. The schema is in `packages/database/prisma/schema.prisma`.

```mermaid
erDiagram
  User ||--o{ Session : has
  User ||--o{ Monitor : owns
  User ||--o{ DomainClaim : makes
  User ||--o| Subscription : has
  User ||--o{ Invoice : receives
  User |o--o| Contact : "is known as"
  Domain ||--o{ Verification : "has reports"
  Domain ||--o{ Monitor : "is watched by"
  Domain ||--o{ DomainClaim : "is claimed by"
  Domain ||--o{ AbuseReport : receives
  Monitor ||--o{ Alert : raises
  Contact ||--o{ Deal : has
  Contact ||--o{ Activity : has
  Contact ||--o{ FollowUp : has
  Contact ||--o{ Ticket : opens
  Ticket ||--o{ TicketMessage : contains
  Content ||--o{ ContentRevision : keeps
  Campaign ||--o{ CalendarEntry : plans
  Invoice ||--o{ Payment : "is paid by"
  Payment ||--o{ Refund : has
```

Rules the database enforces itself:

- `AuditEvent` rejects updates, deletes and truncation through triggers.
- Invoice, payment and refund amounts must be positive.
- A webhook event is unique per provider and event ID, and a payment per provider and reference.
- Invoices cannot be deleted with their user. Account deletion removes the personal details and keeps the invoice.

Money is stored in minor units (cents) as integers.

## Migrations

```bash
pnpm --filter @search-it/database run migrate:dev     # create one during development
pnpm db:migrate                                       # apply in production
```

Integration tests rebuild the schema from the migrations on every run.

## Retention

Defaults: check results 1,095 days, security events 365 days, notifications 180 days. Administrators change them under **System**.
