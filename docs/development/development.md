# Development

| Command | Does |
|---|---|
| `pnpm build` | Builds libraries, API and web in order |
| `pnpm build:libs` | Builds `packages/*` and `services/*`. Run after changing them |
| `pnpm typecheck`, `pnpm lint` | Static checks |
| `pnpm test` | Unit, component and integration tests |
| `pnpm test:e2e` | Browser tests against a production build |
| `pnpm secrets:scan` | Fails if a file looks like it contains a credential |
| `pnpm --filter @search-it/api run openapi` | Rewrites `docs/api/openapi.json` |
| `pnpm --filter @search-it/desktop tauri dev` | Desktop app in development |
| `pnpm --filter @search-it/mobile start` | Expo development server |

## Conventions

- Add a request shape to `packages/contracts` first. The API validates with it and the clients take their types from it.
- Every new API route needs a permission, `@Public()` with a reason, or a signed-in user. A test lists every route that answers without sign-in, so a new public route fails the build until it is added on purpose.
- Use `core.audit` for every change staff make.
- Use `safeFetch` for any address that came from a user. Plain `fetch` is only for fixed provider addresses.
- Colours come from `packages/ui`. A test keeps the CSS file and the TypeScript tokens the same and checks contrast.
- Put text for people in plain words. Say what happened and what to do next.
