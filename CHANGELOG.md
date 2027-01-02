# Release notes

Search-it follows [semantic versioning](https://semver.org). Version 0 means interfaces can still change.

## 0.1.0 (unreleased)

First version.

- **Checks**: DNS, registration (RDAP), certificate, redirects, availability, page metadata, lookalike names and reputation sources. Each report says what was checked, where, when, and what could not be verified.
- **Accounts**: email and password, two-step verification, recovery codes, sessions, data export and deletion.
- **For users**: history, monitoring, alerts, domain ownership proof, a help assistant, bulk checks and API keys.
- **For staff**: CRM, CMS, marketing calendar with approval steps, analytics, billing, reviews, security events and a tamper-evident audit log.
- **Apps**: web, Windows, macOS, Linux, Android and iOS builds.
- **Payments**: code for Stripe, PayPal, M-Pesa and bank transfer. Nothing is connected until an operator adds credentials.

- **Brand**: a logo, icons and social pictures drawn from one source file, used in every app, in printed reports and in emails.

### Known limits

- No payment, email, AI or commercial reputation provider has been connected or tested against a live account.
- Payoneer payments and publishing to social networks are not available.
- The Windows app has been opened and used in an automated run. The macOS, Linux, Android and iOS apps have been built, but nobody has used them on a real device.
- The apps are unsigned and are not in any app store.
- Nobody independent has tested the security of this version.
