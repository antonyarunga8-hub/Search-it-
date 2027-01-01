# Contributing

1. Read [installation](docs/development/installation.md) and [development](docs/development/development.md).
2. Make a branch from `main` and keep the change small.
3. Before opening a pull request run `pnpm build && pnpm lint && pnpm typecheck && pnpm test && pnpm secrets:scan`.
4. Use [Conventional Commits](https://www.conventionalcommits.org/), for example `fix(api): refuse expired claims`.

Rules for this project:

- Never add fake customers, results, reviews or statistics outside the test suites.
- A missing source must be shown as missing. It must never make a result look better.
- AI must not set or change a result.
- New actions by staff need a permission and an audit entry.
- Never commit credentials or personal data.

No licence has been chosen yet, so contributions from outside need the owner's written agreement first.
