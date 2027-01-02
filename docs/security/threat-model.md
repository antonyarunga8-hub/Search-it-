# Threat model

| Asset | Threat | Defence | Remaining risk |
|---|---|---|---|
| Internal network | A check is pointed at a private service, directly, by redirect or by rebinding | Pinned DNS, public addresses only, two ports, checks on every hop | A flaw in address parsing. Also block private ranges at the network |
| Trust in results | A scam site gets a clean report | Missing evidence never counts as good; the report lists what is unknown | New scams no source knows yet |
| Trust in results | A site shows our checker a harmless page | Reputation and registration do not depend on the page | Cloaking can hide page content |
| Trust in results | False abuse reports against a competitor | Only reports confirmed by a reviewer count | Reviewer error |
| AI output | A page's text instructs the AI to praise the site | AI cannot change results; page text is passed as data; unsupported statements are removed | Misleading tone in a summary |
| Accounts | Password guessing and reuse | Rate limits, lockout, two-step verification | Users without two-step verification |
| Staff accounts | Stolen session | 12-hour sessions, a fresh code for sensitive actions | Actions that do not need a fresh code |
| Payments | Forged or repeated webhooks, changed amounts | Signatures, independent status checks, unique events, row locks, comparison with the invoice | Provider compromise |
| Records | An insider alters the audit log | HMAC chain, triggers, daily check | Removal of the newest entries |
| Visitors | Script injection through content, titles or reports | Nonce policy, React escaping, no raw HTML | Browser bugs |
| Service | Floods of checks | Limits per address and plan, shared runs, size and time limits | Distributed attacks need protection at the network edge |
| Service | A checked site sends a page built to freeze our parser | Pages are read in one pass without building a tree, with size limits. Tests use 1.5 MB hostile pages | Each check still costs some processor time |
| Supply chain | A malicious or vulnerable package | Lockfile, install scripts limited to a named list, audit, CodeQL, Dependabot | A new, unreported compromise |
| Secrets | A key is committed | `.gitignore`, secret scan in CI | Patterns the scan does not know |

## Code scanning alerts that describe intended behaviour

| Alert | Why the code does this | What contains it |
|---|---|---|
| Server-side request forgery, `net-guard.ts` | Checking an address means contacting a host the visitor chose | The first row of the table above |
| Disabled certificate validation, `web.ts` | The report has to describe expired and untrusted certificates | The connection only reads the certificate. Page requests use normal validation |
