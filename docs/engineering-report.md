# Engineering report, version 0.1.0

2 January 2027. Results are for commit `d58b059`, unless stated. The brand work that followed has its own [report](brand-delivery-report.md).

**The platform is built and tested, but it is not live.** Nothing has been deployed, and no payment, email or AI provider has been connected.

## 1. What is implemented

| Area | State |
|---|---|
| Domain checks | Working with live sources: DNS, RDAP, TLS, redirects, page, hosting, look-alike names, Cloudflare and Quad9 |
| Search, directory, history, monitoring, alerts, proof of domain control | Working |
| Accounts, roles, two-step verification, data export and deletion | Working |
| CRM, CMS, analytics, reviews, security centre, audit log | Working |
| Marketing | 56 calendar entries over six months and 5 campaign drafts, all waiting for approval. Social posts are published by hand |
| AI assistant, summaries and drafts | Built with limits, cost records and human approval. Not connected |
| Stripe (Visa, Mastercard, Apple Pay), PayPal, M-Pesa, bank transfer | Built. Tested with stand-in replies only |
| Payoneer | Not available. Its checkout is open only to approved merchants |

## 2. Architecture

TypeScript throughout: Next.js, NestJS, PostgreSQL with Prisma, BullMQ on Redis or PostgreSQL, Tauri and Expo. One API holds every rule. Fixed rules decide each result, and AI can only explain it. See the [overview](architecture/overview.md).

## 3. Repository

`apps` (web, api, desktop, mobile), `packages` (contracts, shared, database, ui), `services` (domain-intelligence, ai, workers), `tests`, `infrastructure`, `docs`.

## 4. Test results

From [CI run 53261262164](https://github.com/antonyarunga8-hub/Search-it-/actions/runs/53261262164):

| Check | Result |
|---|---|
| Unit, component and integration tests | 198 passed, 0 failed |
| Browser tests, including accessibility rules in light and dark | 14 passed, 0 failed |
| Lint, types, secret scan | Passed |
| Worker on Redis | Ran its jobs |
| Docker stack | Started and answered |
| Backup and restore drill | Passed |
| Home page, lab run | Largest paint 108 ms, no layout shift |

Not tested: real devices, screen readers, heavy load, or any live provider account. See [testing](development/testing.md).

## 5. Security findings

| Finding | Outcome |
|---|---|
| A 10 KB hostile page could freeze the API | Fixed and tested |
| Invalid API keys were treated as anonymous visitors | Fixed and tested |
| Very long pasted addresses were trimmed before their length was limited | Fixed and tested |
| High-severity advisories in `effect`, `mysql2`, `domutils` | Patched |
| An unused option could turn off certificate validation | Removed |
| Two CodeQL alerts, one critical and one high | Open. They describe intended behaviour, explained in the [threat model](security/threat-model.md). The owner should review and dismiss them |
| Two moderate advisories in `minimatch` | Open. Used only by Expo's build tools |
| Dependency review on pull requests | Passes on pull request 9 |

There has been no independent penetration test.

## 6. Builds

| System | Built | Used |
|---|---|---|
| Web | Yes | Yes, in Chromium |
| Windows | Yes, unsigned | Yes: signed in, checked a domain, restarted, signed out |
| Linux | Yes, unsigned | Yes: signed in, checked a domain |
| macOS | Yes, unsigned | Opened only |
| Android (APK) | Yes, unsigned for stores | Yes, on an emulator: signed in, checked a domain, started monitoring |
| iOS | Simulator build only | Yes, in a simulator: signed in, checked a domain, started monitoring |

## 7. Integration readiness

| Integration | Needs |
|---|---|
| Claude | `ANTHROPIC_API_KEY`. The default model keeps data for 30 days |
| Email | An SMTP service |
| Payments | A merchant account for each provider, then a full sandbox test |
| Google Safe Browsing, VirusTotal, OpenPhish | Keys or agreement. Check their terms for commercial use first |

Settings are listed in [environment variables](development/environment.md).

## 8. Documentation and screenshots

Start at the [documentation index](README.md). The [screenshots](../assets/screenshots/SCREENSHOT-INDEX.md) show the running application with live results.

## 9. Video

[Walkthrough and chapters](video/README.md): 2 minutes 40 seconds, captions, no sound.

## 10. Deployment

Follow the [deployment guide](operations/deployment.md), including its checklist before opening to the public.

## 11. What blocks a public launch

1. A server and a domain
2. An SMTP service, for email confirmation and password resets
3. Plan prices and merchant accounts
4. Privacy policy, terms and refund policy, prepared by a lawyer
5. Signing certificates, and Apple and Google developer accounts
6. A licence decision. All rights are reserved until then
7. An independent security test and a screen-reader test
