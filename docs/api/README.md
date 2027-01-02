# API

Base address: `https://your-site/api`. The full description is in [openapi.json](openapi.json), generated from the code.

## Sign-in

| Client | How |
|---|---|
| Browser | Cookie set by `POST /auth/login`. Changes also need the header `x-search-it-client: 1` |
| Desktop and mobile | `"client": "native"` in the sign-in body returns a token. Send `Authorization: Bearer <token>` |
| Your software | An API key from **Business tools**. Send `Authorization: Bearer sik_…` |

API keys work for checks, not for account or staff routes.

## Check a domain

```bash
curl -X POST https://your-site/api/verify \
  -H "Authorization: Bearer $SEARCH_IT_KEY" -H "Content-Type: application/json" \
  -d '{"input":"example.com"}'
```

The answer holds `report.risk`, `report.riskReasons`, `report.notVerified` and one entry in `report.checks` per source. `cached: true` means the report is less than 15 minutes old; send `"fresh": true` for a new one.

`POST /verify/bulk` takes up to 50 addresses on the Business plan.

## Limits

| | Checks | Monitors | AI requests |
|---|---|---|---|
| Signed out | 10 an hour per address | None | None |
| Free | 25 a day | 3 | 10 a day |
| Pro | 250 a day | 50 | 100 a day |
| Business | 2,500 a day | 500 | 500 a day |

Limits answer with `429` or `402` and a `code`.

| Code | Meaning |
|---|---|
| `SIGN_IN_FOR_MORE` | The hourly limit without an account is used |
| `PLAN_LIMIT` | The plan's limit is used |
| `API_KEY_INVALID` | The key is wrong or revoked, or the account has no Business plan |
| `MFA_REQUIRED` | Staff routes need two-step verification |
| `CONFIRMATION_REQUIRED` | Send a fresh code to `POST /auth/elevate`, then repeat the request |
| `AI_NOT_CONFIGURED`, `EMAIL_NOT_CONFIGURED`, `PROVIDER_NOT_CONFIGURED` | The owner has not connected that service |
