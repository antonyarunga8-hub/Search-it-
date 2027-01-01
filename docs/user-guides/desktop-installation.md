# Desktop app

The desktop app has every feature of the website, including the staff area. It keeps your session in Windows Credential Manager, macOS Keychain or the Linux Secret Service.

## Install a build

1. Open **Actions > Desktop builds** in the repository, choose the latest successful run, and download the file for your system.
2. Unzip it and open the installer: `.exe` on Windows, `.dmg` on macOS, `.AppImage` or `.deb` on Linux.

The builds are unsigned, because signing needs the owner's certificates. Windows SmartScreen and macOS Gatekeeper will warn you. Only continue with a file you downloaded from this repository.

## Build it yourself

Install Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/), then:

```bash
pnpm install && pnpm build:libs
VITE_API_URL=https://your-site/api pnpm --filter @search-it/desktop tauri build
```

The installer is in `apps/desktop/src-tauri/target/release/bundle`. Without `VITE_API_URL` the app connects to `http://localhost:3000/api`.

The API must list the app's origin in `CORS_ORIGINS`: `http://tauri.localhost` for Windows, `tauri://localhost` for macOS and Linux.
