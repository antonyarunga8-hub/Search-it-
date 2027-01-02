# Security architecture

## Accounts

- Passwords: Argon2id (19 MiB, 2 passes). Common and predictable passwords are refused.
- Sessions: random tokens, stored as SHA-256 hashes, revocable per device. They last 30 days, or 12 hours for staff.
- Eight failed sign-ins lock an account for 15 minutes. Wrong passwords and unknown addresses give the same answer.
- Two-step verification uses authenticator apps. Secrets are encrypted with AES-256-GCM, each code works once, and recovery codes are stored hashed.
- Staff cannot open staff routes without it.
- Sensitive actions (roles, disabling accounts, settings, prices, refunds, bank transfers, exports, campaign email) need a new code within the last 10 minutes.

## Roles

| Role | Can |
|---|---|
| Support | Use the CRM, read accounts, request AI drafts |
| Editor | Write content and send it for review |
| Marketer | Plan campaigns, write content, read the CRM and analytics, request AI drafts |
| Finance | Manage billing, read analytics |
| Security | Security centre, audit log, monitoring, reviews, read accounts and system status |
| Administrator | Everything, including approving and publishing |

Permissions live in `packages/contracts` and are enforced by the API. A test checks every staff area against every role.

## Requests

- Cookies are HttpOnly and SameSite=Lax, and Secure on HTTPS. Changes also need a custom header and a matching origin.
- Every body is validated against a schema. Database access uses Prisma or parameterised SQL.
- The page policy allows only scripts with a per-page nonce. Markdown from the CMS is rendered without raw HTML.
- Uploads are decoded and re-encoded to WebP, so the original file and its metadata are never stored.

## Outbound requests (SSRF)

Checks visit addresses that strangers provide, so `safeFetch`:

- allows only HTTP and HTTPS on ports 80 and 443, with no credentials in the address;
- resolves the name once, refuses it if any answer is private or reserved, and connects to that exact address, which defeats DNS rebinding;
- repeats those steps for every redirect, and limits their number, the total time and the size;
- drops credentials when a redirect changes origin.

## Audit log

Each entry contains an HMAC of its content and of the previous entry. Triggers refuse edits and deletions. Someone with full database access could remove the triggers, but without `AUDIT_KEY` they cannot produce a valid chain, and the daily check raises a critical event. Deleting entries from the end is not detectable by the chain alone: record the newest hash elsewhere if you need that.

## Payments

Card details are entered on the provider's page and never reach this system. A plan becomes active only after a signed Stripe event, a PayPal event verified with PayPal, an M-Pesa status query to Safaricom, or a bank transfer recorded by finance staff.

## Known limits

- No hardware key or passkey support yet.
- Session IP addresses and user agents are stored for the device list and deleted with the session.
- No independent penetration test has been done.
