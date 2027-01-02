# Troubleshooting

| Problem | Cause and fix |
|---|---|
| The API stops with "ENCRYPTION_KEY must be 32 bytes" | Generate the key as shown in [installation](../development/installation.md) |
| Pages load but every action fails | The web server cannot reach the API. Check `API_INTERNAL_URL`. The rewrite address is fixed at build time |
| "This request did not come from the Search-it app" | The request came from an address other than `APP_URL`. Open the site at exactly that address |
| Sign-in works but you are signed out at once | `APP_URL` is `https:` and the page was opened over plain HTTP, so the browser dropped the secure cookie |
| Everyone shares one rate limit | `TRUST_PROXY` is too low, so all visitors seem to have the proxy's address |
| The staff area asks for two-step verification | Turn it on in **Settings**. If it is already on, sign out and sign in with a code |
| "That code is not right" | Check the phone's clock. A code also works only once, so wait for the next |
| Monitors do not run | Start the worker. **Admin > System** shows the last run of each job |
| Registration shows "could not be checked" | Some registries have no RDAP service, and some limit requests. The report says which |
| Many checks say "not connected" | Those sources need keys. See [environment variables](../development/environment.md) |
| Checks are refused for a site you can open | The name resolves to a private address on your network |
| The desktop or mobile app cannot connect | Set the API address when building it, and add its origin to `CORS_ORIGINS` |
| `pnpm install` fails with EPERM on Windows | A running `next` or `node` process holds a file. Stop it and try again |
| Expo fails with `EINVAL: invalid argument, readlink` on Windows | OneDrive has replaced files in the project with placeholders. Move the project to a folder OneDrive does not manage, then run `pnpm install` |
| The Windows desktop build crashes in `rustc` | Not enough memory. Close other programs and set `CARGO_BUILD_JOBS=2` |

API errors are logged by the API process. The worker writes one JSON line per job.
