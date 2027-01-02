import { defineConfig, devices } from '@playwright/test';
/** Runs against the production web build and the real API, with a disposable database and fixture checks. */
export default defineConfig({
  testDir: './e2e', outputDir: './test-results', workers: 1, timeout: 90_000, expect: { timeout: 15_000 }, retries: 0, reporter: process.env.CI ? [['list'], ['github']] : [['list']],
  use: { baseURL: 'http://localhost:3000', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node support/e2e-server.ts', url: 'http://127.0.0.1:4000/api/health', reuseExistingServer: false, timeout: 120_000 },
    { command: 'node ../apps/web/node_modules/next/dist/bin/next start ../apps/web -p 3000', url: 'http://localhost:3000/icon.svg', reuseExistingServer: false, timeout: 60_000 },
  ],
});
