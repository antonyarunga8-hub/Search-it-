# Walkthrough video

[search-it-walkthrough.webm](search-it-walkthrough.webm) is a screen recording of the real application. GitHub may ask you to download it; any modern browser plays it.

It was recorded on a local installation with live domain checks. The bar at the bottom holds captions added by the recording script, and there is no sound. The accounts in it were created for the recording. No AI, email or payment provider was connected, and the screens show that.

## Record it again

1. Start the API, worker and web app ([installation](../development/installation.md)). Use an empty local database, because the recording shows whatever the installation contains.
2. Run:

```bash
pnpm --filter @search-it/tests exec playwright install chromium
pnpm --filter @search-it/tests run capture:video
```

The first run creates a local administrator, `operator@search-it.local`, with a random password kept in `.local/operator.json`. Never run it against a public site.
