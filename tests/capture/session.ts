import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { totpAt, totpStep } from '@search-it/api/crypto';
export const ROOT = resolve(import.meta.dirname, '../..'), SITE = process.env.CAPTURE_URL ?? 'http://localhost:3000';
const FILE = resolve(ROOT, '.local/operator.json');
interface Operator { email: string; password: string; secret?: string; lastStep?: number }
/** The local operator account used for captures. Its password is random and stays in .local, which is never committed. */
export function operator(): Operator {
  try { return JSON.parse(readFileSync(FILE, 'utf8')) as Operator; } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  const o = { email: 'operator@search-it.local', password: randomBytes(18).toString('base64url') }; mkdirSync(resolve(ROOT, '.local'), { recursive: true }); writeFileSync(FILE, JSON.stringify(o), { flag: 'wx', mode: 0o600 });
  execFileSync(process.execPath, ['--env-file-if-exists=.env', 'apps/api/dist/create-admin.js'], { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, ADMIN_EMAIL: o.email, ADMIN_NAME: 'Operator', ADMIN_PASSWORD: o.password } });
  return o;
}
/** A code works once, so this waits for the next one when needed. */
export async function nextCode(o: Operator): Promise<string> { while (totpStep() <= (o.lastStep ?? 0)) await new Promise((r) => setTimeout(r, 1000)); o.lastStep = totpStep(); writeFileSync(FILE, JSON.stringify(o)); return totpAt(o.secret!, o.lastStep); }
export async function signIn(page: Page): Promise<Operator> {
  const o = operator(); await page.goto(`${SITE}/login`); await page.getByLabel('Email').fill(o.email); await page.getByLabel('Password').fill(o.password); await page.getByRole('button', { name: 'Sign in' }).click();
  if (o.secret) { await page.getByLabel('Code').fill(await nextCode(o)); await page.getByRole('button', { name: 'Confirm' }).click(); await page.waitForURL('**/app'); return o; }
  await page.waitForURL('**/app'); await page.goto(`${SITE}/app/settings`); await page.getByRole('button', { name: 'Set up two-step verification' }).click(); o.secret = (await page.locator('#security code').innerText()).trim();
  await page.getByLabel('6-digit code').fill(await nextCode(o)); await page.getByRole('button', { name: 'Turn on' }).click(); await page.getByRole('button', { name: 'I have saved them' }).click(); return o;
}
export async function call(page: Page, path: string, body?: unknown, method?: string): Promise<any> {
  return page.evaluate(async ([p, b, m]) => { const r = await fetch('/api' + p, { method: (m as string) ?? (b ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', 'x-search-it-client': '1' }, ...(b ? { body: JSON.stringify(b) } : {}) }); return r.json().catch(() => null); }, [path, body ?? null, method ?? null] as const);
}
