# Frontend

Next.js 16 with React 19. Source: `apps/web`.

| Folder | Contents |
|---|---|
| `app/(site)` | Public pages, rendered on the server |
| `app/app` | User area |
| `app/admin` | Staff area. Menu items follow the signed-in person's permissions |
| `components` | Shared pieces. `ui.tsx` holds forms, tables, charts and dialogs |
| `lib` | API client and formatting |

`proxy.ts` sets a new script nonce on every page. Inline scripts without it do not run.

## Design

The mark of the product is the address field: it highlights the part of an address that decides who controls the page. Text uses Atkinson Hyperlegible, a typeface made for readers with low vision. Navy is the brand colour and marigold marks the controlling domain. Results always carry words and an icon as well as colour.

Each page handles loading, error, empty and ready states through `Loaded`, `Empty` and `Problem`.

## Desktop and mobile

The desktop app imports the web components directly. `apps/desktop/vite.config.ts` replaces the Next.js router and the API client with desktop versions. Changing a shared component therefore changes both.

The mobile app has its own native screens and shares contracts, domain rules, help text and colours.
