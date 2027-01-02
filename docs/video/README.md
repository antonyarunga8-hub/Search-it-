# Walkthrough video

[search-it-walkthrough.webm](search-it-walkthrough.webm) is a screen recording of the real application. GitHub may ask you to download it; any modern browser plays it.

It was recorded on a local installation with live domain checks. The bar at the bottom holds captions added by the recording script, and there is no sound. The accounts in it were created for the recording. No AI, email or payment provider was connected, and the screens show that.

## Chapters

| Time | Shows |
|---|---|
| 0:00 | Search-it: see who is really behind a web address |
| 0:14 | A live check: DNS, registration, certificate, page and reputation |
| 0:28 | A public test domain that security sources list on purpose |
| 0:36 | Create an account |
| 0:42 | The user dashboard |
| 0:46 | Monitoring repeats the check and raises alerts |
| 0:54 | The assistant. AI is not connected here, so it searches the help pages and says so |
| 1:00 | Plans and payment methods. No provider is connected on this installation |
| 1:08 | Account security and personal data |
| 1:17 | Staff area: operations overview |
| 1:23 | CRM: contacts come only from real sign-ups, requests or approved imports |
| 1:29 | Content: drafts need review and approval |
| 1:38 | Marketing: a researched six-month calendar awaiting approval |
| 1:47 | Analytics from this installation |
| 1:55 | Billing operations, providers and webhooks |
| 2:03 | Security centre |
| 2:09 | Audit log |
| 2:17 | Integrations show their true state |
| 2:26 | The same site on a phone. Desktop and mobile apps use the same API |
| 2:36 | No report can prove that a website is safe. Search-it shows the evidence |

## Record it again

1. Start the API, worker and web app ([installation](../development/installation.md)). Use an empty local database, because the recording shows whatever the installation contains.
2. Run:

```bash
pnpm --filter @search-it/tests exec playwright install chromium
pnpm --filter @search-it/tests run capture:video
```

The first run creates a local administrator, `operator@search-it.local`, with a random password kept in `.local/operator.json`. Never run it against a public site.
