# Environment variables

Copy `.env.example` to `.env`. An integration left blank is shown as **Not configured** and its actions are refused.

| Variable | Needed | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection |
| `ENCRYPTION_KEY` | Yes | 32 bytes in base64. Encrypts two-step secrets |
| `AUDIT_KEY` | Yes | At least 32 characters. Signs the audit chain |
| `APP_URL` | Yes | Public web address. An `https:` value turns on secure cookies |
| `API_PORT`, `API_HOST` | No | Default `4000` on `127.0.0.1` |
| `API_INTERNAL_URL` | Web | Where the web server reaches the API. Read at build time and at run time |
| `CORS_ORIGINS` | Desktop, mobile web | Origins that may call the API with a bearer token |
| `TRUST_PROXY` | Yes behind proxies | Number of trusted proxies. A wrong value breaks rate limits by address |
| `REDIS_URL` | No | Uses Redis for queues. Blank uses PostgreSQL |
| `DNS_SERVERS` | No | Comma-separated resolvers for checks |
| `STORAGE_DRIVER` | No | `local` or `s3` |
| `STORAGE_LOCAL_DIR` | Local storage | Folder for images |
| `S3_*` | S3 storage | Endpoint, region, bucket and keys |
| `SMTP_URL`, `MAIL_FROM` | Email | Password reset, confirmation, alert and campaign email |
| `ANTHROPIC_API_KEY`, `AI_MODEL` | AI | Claude. The default model is `claude-opus-5-6` |
| `OPENPHISH_ENABLED` | No | `true` turns on the OpenPhish feed |
| `GOOGLE_SAFE_BROWSING_KEY`, `URLHAUS_AUTH_KEY`, `VIRUSTOTAL_API_KEY` | No | Extra reputation sources |
| `PAYMENTS_MODE` | Payments | `sandbox` or `production`, for every provider together |
| `STRIPE_*`, `MPESA_*`, `PAYPAL_*`, `BANK_*` | Payments | See [billing operations](../admin-guides/billing.md) |

Claude Opus 5.6 requires 30-day data retention on the Anthropic account. Organisations with zero data retention need another model in `AI_MODEL`.

Client builds read two more: `VITE_API_URL` (desktop) and `EXPO_PUBLIC_API_URL` (mobile). Both are public and contain no secret.
