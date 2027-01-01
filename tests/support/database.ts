import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { createPrisma } from '@search-it/database';
import { TEST_DB } from './env.ts';
/** Recreates the schema from the real migrations, so every run also tests them. */
export async function setup() {
  const db = createPrisma(TEST_DB);
  await db.$executeRawUnsafe('DROP SCHEMA public CASCADE'); await db.$executeRawUnsafe('CREATE SCHEMA public'); await db.$disconnect();
  const pkg = resolve(import.meta.dirname, '../../packages/database');
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], { cwd: pkg, shell: true, stdio: 'pipe', env: { ...process.env, DATABASE_URL: TEST_DB } });
  execFileSync(process.execPath, ['dist/seed.js'], { cwd: pkg, stdio: 'pipe', env: { ...process.env, DATABASE_URL: TEST_DB } });
}
