import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
const web = resolve(import.meta.dirname, '../apps/web') + '/';
export default defineConfig({
  test: { projects: [
    { test: { name: 'unit', include: ['unit/**/*.test.ts'] } },
    { plugins: [react()], resolve: { dedupe: ['react', 'react-dom'], alias: [{ find: /^@\//, replacement: web }] }, test: { name: 'component', include: ['component/**/*.test.tsx'], environment: 'jsdom', testTimeout: 30_000 } },
    { test: { name: 'integration', include: ['integration/**/*.test.ts'], globalSetup: ['support/database.ts'], setupFiles: ['support/env.ts'], fileParallelism: false, hookTimeout: 60_000, testTimeout: 30_000 } },
  ] },
});
