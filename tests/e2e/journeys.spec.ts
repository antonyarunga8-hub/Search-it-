import { expect, test } from '@playwright/test';
import { confirmIdentity, db, signUp, signUpAdmin } from '../support/browser.ts';
test('a visitor checks an address and reads the evidence', async ({ page }) => {
  await page.goto('/'); const f = page.getByRole('textbox').first(); await f.fill('https://paypal.com.account-check.net/login'); await expect(page.getByText('Look closely')).toBeVisible();
  await f.fill('shop.example.com'); await f.press('Enter'); await expect(page).toHaveURL(/^http:\/\/localhost:3000\/report\/shop\.example\.com(\?|$)/); await expect(page.getByText('No warnings found').first()).toBeVisible(); await expect(page.getByText('never proves that a website is safe').or(page.getByText(/not a guarantee|cannot prove|does not prove/i)).first()).toBeVisible();
  await page.locator('summary', { hasText: 'dns.records' }).first().click(); await expect(page.getByText('fixture').first()).toBeVisible(); await expect(page.getByRole('heading', { name: 'What we could not verify' })).toBeVisible();
});
test('a person signs up, monitors up to the plan limit and sees why a fourth is refused', async ({ page }) => {
  await signUp(page); await page.getByRole('link', { name: 'Monitoring' }).first().click(); await expect(page.getByText('No domains are monitored yet')).toBeVisible();
  for (const d of ['one.example.com', 'two.example.com', 'three.example.com']) { await page.getByLabel('Domain', { exact: true }).fill(d); await page.getByRole('button', { name: 'Start monitoring' }).click(); await expect(page.getByRole('link', { name: d })).toBeVisible(); }
  await page.getByLabel('Domain', { exact: true }).fill('four.example.com'); await page.getByRole('button', { name: 'Start monitoring' }).click(); await expect(page.getByRole('link', { name: 'See plans' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click(); await expect(page).toHaveURL('http://localhost:3000/'); await page.goto('/app'); await expect(page).toHaveURL(/\/login\?next=%2Fapp/);
});
test('wrong details are explained and sign-in returns to the page asked for', async ({ page }) => {
  const email = await signUp(page); await page.context().clearCookies(); await page.goto('/app/alerts'); await page.getByLabel('Email').fill(email); await page.getByLabel('Password').fill('not the password'); await page.getByRole('button', { name: 'Sign in' }).click(); await expect(page.getByRole('alert').filter({ hasText: /./ }).first()).toBeVisible();
  await page.getByLabel('Password').fill('violet harbour tractor 42'); await page.getByRole('button', { name: 'Sign in' }).click(); await expect(page.getByRole('heading', { level: 1, name: 'Alerts' })).toBeVisible();
});
test('ordinary accounts cannot open the staff area', async ({ page }) => { await signUp(page); await page.goto('/admin'); await expect(page.getByRole('heading', { name: 'This area is for staff' })).toBeVisible(); });
test('an administrator reviews, publishes, exports and verifies the audit log', async ({ page }) => {
  page.on('dialog', (d) => d.accept()); const a = await signUpAdmin(page); await page.goto('/admin'); await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
  await page.goto('/admin/cms/new'); await page.getByLabel('Title', { exact: true }).fill('Browser test article'); await page.getByLabel('Address part').fill('browser-test-article'); await page.getByLabel('Text (Markdown)').fill('Hello <script>window.hacked = 1</script> **world**'); await page.getByRole('button', { name: 'Save as draft' }).click(); await expect(page.getByRole('heading', { level: 1, name: 'Browser test article' })).toBeVisible();
  for (const b of ['Send for review', 'Approve', 'Publish now']) await page.getByRole('button', { name: b, exact: true }).click(); await page.getByRole('link', { name: 'View live' }).click(); await expect(page.locator('strong', { hasText: 'world' })).toBeVisible(); expect(await page.evaluate(() => (window as never as { hacked?: number }).hacked)).toBeUndefined();
  await page.goto('/admin/system'); await page.getByRole('tab', { name: 'Exports' }).or(page.getByRole('button', { name: 'Exports' })).first().click(); const dl = page.waitForEvent('download'); await page.getByRole('button', { name: /contacts/i }).first().click(); await confirmIdentity(page, a); expect((await dl).suggestedFilename()).toBe('search-it-contacts.csv');
  await page.goto('/admin/audit'); await page.getByRole('button', { name: 'Check the chain' }).click(); await expect(page.getByText('The chain is intact')).toBeVisible(); expect(await db.auditEvent.count({ where: { action: 'data.exported' } })).toBeGreaterThan(0);
});
test('a failed service shows a clear message and recovers', async ({ page }) => {
  await signUp(page); await page.route('**/api/my/monitors', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"code":"DOWN","message":"The service is busy. Try again."}' })); await page.goto('/app/monitors'); await expect(page.getByText('The service is busy. Try again.')).toBeVisible(); await page.unroute('**/api/my/monitors'); await page.getByRole('button', { name: 'Try again' }).click(); await expect(page.getByText('No domains are monitored yet')).toBeVisible();
});
