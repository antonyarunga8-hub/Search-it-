# Screenshots

These are JPEG captures of the running application, taken by [`tests/capture/screenshots.ts`](../../tests/capture/screenshots.ts). They are not mockups.

- The installation was new and empty, so most staff pages show few or no records. No customers, payments or statistics were invented.
- The one account, `operator@search-it.local`, was created for the capture.
- Domain results come from live checks made at that moment. They can differ today. [checks.txt](checks.txt) lists the results.
- `malware.testcategory.com` and `expired.badssl.com` are public test sites that exist to trigger warnings.
- No AI, email or payment provider was connected, and the pages say so.

| Folder | Shows |
|---|---|
| [public](public) | Home page, domain search, verification report, full website intelligence, high-risk report, search results, methodology, plans, dark theme |
| [user](user) | Dashboard, monitoring, assistant, subscription and payment methods, account security |
| [staff](staff) | Admin dashboard, CRM, CMS and editor, marketing calendar, analytics, billing, security centre, audit trail, integrations, reviews, accounts |
| [mobile](mobile) | The website at phone size, and the mobile app's own screens drawn by a browser at phone size (not a photo of a device) |
| [desktop](desktop) | The Windows app's dashboard and a live report, without the window frame |

The desktop pictures come from a Windows build opened on a clean GitHub machine by [`tests/capture/desktop.ts`](../../tests/capture/desktop.ts). That build differs from a release only in having a local debugging port, which the script needs. [run.txt](desktop/run.txt) lists what it did. The macOS and Linux apps have been built but not opened.
