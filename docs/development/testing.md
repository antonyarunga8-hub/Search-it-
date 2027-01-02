# Testing

| Suite | Command | What it uses |
|---|---|---|
| Unit | `pnpm --filter @search-it/tests run test:unit` | No network, no database. Also runs the component tests |
| Integration | `pnpm --filter @search-it/tests run test:integration` | The real API with a disposable database, `searchit_test`, rebuilt from the migrations on every run |
| Browser | `pnpm test:e2e` | The production web build and the real API in Chromium. Ports 3000 and 4000 must be free |

`pnpm test` runs the first two. Run `pnpm build` first. The integration and browser suites also need PostgreSQL (`pnpm db:local`, or set `TEST_DATABASE_URL`).

## What they cover

- **Unit**: domain parsing, look-alike detection, risk rules, the network guard, hostile web pages, encryption, rule-based AI fallbacks, design contrast, brand files, email escaping.
- **Component**: report, address field and form behaviour.
- **Integration**: accounts, two-step verification, permissions, request forgery, plan limits, CRM, CMS, marketing approvals, payment webhooks, audit chain. Every route in the API description is called without signing in to confirm it is protected.
- **Browser**: main journeys, 37 pages in light and dark against the WCAG 2.2 AA rules in axe, a 360-pixel phone width, keyboard use, security headers, and loading speed.

Automated accessibility rules find only part of all problems. Nobody has tested with a screen reader yet.

## Test data

Live checks are replaced by fixtures, so a test never contacts a real website. Payment tests use stand-in replies written from each provider's documentation, not a real account. Fixtures exist only in `tests/` and never reach a production database.

## In GitHub Actions

| Workflow | Does |
|---|---|
| CI | Lint, types, secret scan, all three suites, dependency audit, the worker on Redis, the Docker stack, and a backup and restore drill |
| Security | CodeQL on every push. Dependency review on pull requests |
| Desktop builds | Windows, macOS and Linux installers |
| Mobile builds | Android APK and iOS simulator app |
| Capture documentation | Starts an empty installation, takes the screenshots and video with live checks, then opens the built Windows app and signs in |
| Capture native apps | Opens the built Android, iPhone, Linux and macOS apps and takes pictures of them |

## Screenshots and video

Push to a branch named `docs/capture-` plus anything for the website, the video and Windows, or `docs/native-` plus anything for the other apps. The results are committed to that branch.

[`tests/capture/library.ts`](../../tests/capture/library.ts) lists every picture. After adding one, write the index again:

```bash
node tests/capture/index.ts
```
