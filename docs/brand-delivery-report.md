# Brand delivery report

2 January 2027. Covers the identity, the documentation and the repository page. The platform itself is covered by the [engineering report](engineering-report.md).

## 1. Logo

Two directions were drawn.

| Concept | Outcome |
|---|---|
| A shield turned 45 degrees to form a lens | Rejected. It looked like a fish |
| An upright lens with a shield's shoulders, holding the dot and hyphen of a web address | **Chosen.** It stays clear at 16 pixels and avoids a tick, which would suggest that a site is safe |

The name is set in the product's own typeface and saved as outlines. Colours match the existing design, which did not change.

## 2. Files

| What | Where |
|---|---|
| Logos, icons, favicon, brand sheet, guidelines | [`assets/brand`](../assets/brand/brand-guidelines.md) |
| Source that draws them all | `packages/ui/brand`, run with `pnpm brand` |
| Screenshot library and index | [`assets/screenshots`](../assets/screenshots/SCREENSHOT-INDEX.md) |
| Featured screenshots | `docs/screenshots/featured`, seven pictures |
| Visual documentation | [`docs/visual-documentation`](visual-documentation/README.md) |

## 3. Where the brand is used

| Area | Done |
|---|---|
| Website | Header, footer, sign-in, sign-up, every account and staff page, error pages, favicon, home-screen icon, web manifest, link previews |
| Reports | Logo and time of the check when printed or saved as PDF |
| Desktop | Window, app icon and installer icon |
| Phones | Header, app icon, Android adaptive and one-colour icon, splash screen |
| Email | Logo inside the message, with a plain-text copy. Tested without sending, because no email service is connected |

In-app notifications are text only. Loading and empty states keep the page's own header and have no separate logo.

## 4. Repository page

| Item | State |
|---|---|
| README | Rewritten |
| Description and topics | Set on GitHub |
| Social preview | Uploaded to GitHub |
| Website link | Empty, because there is no public site |

The description does not call the product "AI-powered". AI is built but not connected.

## 5. Documentation

- The [user manual](user-guides/user-manual.md) and [administrator manual](admin-guides/administrator-manual.md) now cover registration to recovery, with real pictures.
- Account pages link to the matching help text.
- The [video](video/README.md) was recorded again: 20 chapters, captions, no sound.

## 6. Checks

| Check | Result |
|---|---|
| Lint and types | Pass |
| Unit, component and integration tests | 205 pass |
| Browser tests, with accessibility rules | 15 pass |
| Brand files exist in the right size and are served | Pass, part of the tests above |
| Secret scan | Nothing found |
| Links and pictures in the documents | No broken ones |
| Container, desktop and phone builds on GitHub | Pass on `fd8d121`. Later commits change only the capture script, pictures and documents |
| CodeQL code scanning | **Fails.** It reports one critical alert: the server fetches an address a visitor typed. That is what Search-it does, and the fetch is limited to public addresses. The owner decides whether to dismiss it |

The iPhone run found a real fault. Sign-in failed with a technical message when the app could not use the Keychain, which happened in unsigned simulator builds. The builds are now signed locally, and the app explains the failure in plain words.

## 7. Platforms

| Platform | What ran |
|---|---|
| Web | All pages, light and dark, desktop and phone size, in Chromium |
| Windows | Built app: signed in, live check, restart, sign-out |
| Linux | Built app: signed in, live check |
| macOS | Built app: opened, sign-in screen shown. Nobody signed in |
| Android | Built app on an emulator: signed in, live check, monitoring, alerts, assistant |
| iPhone | Built app in a simulator: signed in, live check, monitoring, alerts, assistant |

No physical phone was used, and no screen reader.

## 8. Commits

The identity arrived in `ab4d96b`, and the documentation in the commits that follow it on `feat/brand-identity`. Pull request [9](https://github.com/antonyarunga8-hub/Search-it-/pull/9) shows whether they are on `main`.

## 9. Checklist

- [x] Logo, variants, icons, brand sheet and guidelines
- [x] Brand in the web, desktop and phone apps, reports and emails
- [x] README, description, topics and social preview
- [x] Featured screenshots, library and index
- [x] Visual documentation, diagrams, guides and video
- [ ] Trademark search for the name and logo
- [ ] Licence decision
- [ ] Test on physical phones and with a screen reader
- [ ] Signed installers and store listings, which need the owner's accounts
- [ ] Connected email, AI and payment services
