import { expect, type Page } from '@playwright/test';
import { createPrisma } from '@search-it/database';
import { totpAt, totpStep } from '@search-it/api/crypto';
import { TEST_DB } from './env.ts';
export const PASSWORD = 'violet harbour tractor 42';
export const db = createPrisma(TEST_DB);
let n = 0;
export async function signUp(page: Page, name = 'Amina Test') {
  const email = `e2e${++n}-${Date.now()}@example.com`;
  await db.rateBucket.deleteMany({ where: { key: { not: { startsWith: 'seq:' } } } });
  await page.goto('/register'); await page.getByLabel('Name').fill(name); await page.getByLabel('Email', { exact: true }).fill(email); await page.getByLabel('Password').fill(PASSWORD); await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: `Hello, ${name.split(' ')[0]}` })).toBeVisible(); return email;
}
/** Turns on two-step verification through the real screens. */
export async function enableMfa(page: Page) {
  await page.goto('/app/settings'); await page.getByRole('button', { name: 'Set up two-step verification' }).click(); const secret = (await page.locator('#security code').innerText()).trim();
  await page.getByLabel('6-digit code').fill(totpAt(secret, totpStep())); await page.getByRole('button', { name: 'Turn on' }).click(); await expect(page.getByText('Two-step verification is on.')).toBeVisible(); await page.getByRole('button', { name: 'I have saved them' }).click(); return secret;
}
export async function signUpAdmin(page: Page) { const email = await signUp(page, 'Operator Test'); await db.user.update({ where: { email }, data: { roles: ['USER', 'ADMIN'] } }); const secret = await enableMfa(page); return { email, secret }; }
export async function confirmIdentity(page: Page, x: { email: string; secret: string }) { const d = page.getByRole('dialog', { name: 'Confirm it’s you' }); await expect(d).toBeVisible(); await db.user.update({ where: { email: x.email }, data: { mfaLastStep: 0 } }); await d.getByLabel('6-digit code').fill(totpAt(x.secret, totpStep())); await d.getByRole('button', { name: 'Confirm' }).click(); await expect(d).toBeHidden(); }
