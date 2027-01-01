# Backend

NestJS 12 on Express 5. Source: `apps/api/src`.

| File | Responsibility |
|---|---|
| `app.ts` | Modules, security headers, CORS, body limits, OpenAPI |
| `http.ts` | Guard for sessions, API keys, CSRF, permissions, elevation and rate limits; schema validation; error format |
| `core.ts` | Shared services: database, audit, security events, counters, settings, queue |
| `auth.controller.ts` | Accounts, sessions, two-step verification, data export and deletion |
| `domains.controller.ts` | Checks, search, directory, monitors, alerts, ownership claims, API keys |
| `ai.controller.ts` | Explanations, questions, drafts, budget and limits |
| `crm.controller.ts`, `cms.controller.ts`, `marketing.controller.ts` | Business tools |
| `payments/` | Providers, checkout, webhooks, settlement, refunds, reconciliation |
| `admin.controller.ts` | Operations, security centre, audit, jobs, exports |

## Errors

Every error has the same shape:

```json
{ "code": "PLAN_LIMIT", "message": "Your plan includes 25 checks a day." }
```

`message` is written for the person using the app. Unexpected errors are logged on the server and answered with a general message.

## AI boundary

All AI calls go through `AiProvider` in `services/ai`. `AiGate` checks the switch, the monthly budget and the user's daily limit before each call, and records tokens, cost and outcome after it. Staff drafts are stored as proposals and change nothing until a person approves them.
