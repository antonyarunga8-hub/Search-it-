import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { signUp, signUpAdmin } from '../support/browser.ts';
const PUBLIC = ['/', '/search', '/directory', '/assistant', '/pricing', '/blog', '/help', '/methodology', '/contact', '/login', '/register', '/forgot', '/report/shop.example.com?check=1', '/no-such-page'];
const USER = ['/app', '/app/history', '/app/monitors', '/app/alerts', '/app/domains', '/app/assistant', '/app/business', '/app/billing', '/app/support', '/app/settings'];
const STAFF = ['/admin', '/admin/users', '/admin/reviews', '/admin/monitoring', '/admin/crm', '/admin/cms', '/admin/marketing', '/admin/billing', '/admin/analytics', '/admin/ai', '/admin/security', '/admin/audit', '/admin/system'];
async function audit(page: Page, paths: string[]) {
  const bad: string[] = [];
  for (const p of paths) for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' }); await page.goto(p); await page.locator('h1').first().waitFor(); await page.waitForLoadState('networkidle');
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze(); for (const v of r.violations) bad.push(`${p} (${theme}) ${v.id}: ${v.nodes.slice(0, 2).map((x) => x.target.join(' ')).join(' | ')}`);
    await page.setViewportSize({ width: 360, height: 740 }); const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 1) bad.push(`${p} (${theme}) is ${over}px too wide on a phone`); await page.setViewportSize({ width: 1280, height: 800 });
  }
  expect(bad).toEqual([]);
}
test.describe('accessibility and phone layout (WCAG 2.2 AA rules in axe)', () => {
  test.setTimeout(400_000);
  test('public pages', async ({ page }) => audit(page, PUBLIC));
  test('account pages', async ({ page }) => { await signUp(page); await audit(page, USER); });
  test('staff pages', async ({ page }) => { await signUpAdmin(page); await audit(page, STAFF); });
});
test('the main task works with a keyboard alone', async ({ page }) => { await page.goto('/'); await page.keyboard.press('Tab'); await expect(page.locator(':focus')).toHaveText(/skip/i); await page.keyboard.press('Enter'); for (let i = 0; i < 12 && !(await page.locator('input:focus').count()); i++) await page.keyboard.press('Tab'); await page.keyboard.type('example.org'); await page.keyboard.press('Enter'); await expect(page).toHaveURL(/^http:\/\/localhost:3000\/report\/example\.org(\?|$)/); });
test('pages send protective headers and block injected scripts', async ({ page }) => {
  const r = (await page.goto('/'))!, h = r.headers(); expect(h['content-security-policy']).toMatch(/script-src 'self' 'nonce-/); expect(h['content-security-policy']).not.toMatch(/script-src[^;]*unsafe-inline/); expect(h['x-content-type-options']).toBe('nosniff'); expect(h['x-frame-options']).toBe('DENY'); expect(h['x-powered-by']).toBeUndefined();
  await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<img src=x onerror="window.pwned=1">'; document.body.append(d); }); await page.waitForTimeout(500); expect(await page.evaluate(() => (window as never as { pwned?: number }).pwned)).toBeUndefined();
});
test('public pages load without console errors', async ({ page }) => { const errors: string[] = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message)); for (const p of PUBLIC.filter((x) => x !== '/no-such-page')) { await page.goto(p); await page.waitForLoadState('networkidle'); } expect(errors).toEqual([]); });
test('the home page meets the Core Web Vitals targets in this lab run', async ({ page }) => {
  await page.goto('/login'); await page.goto('/'); await page.waitForLoadState('networkidle');
  const v = await page.evaluate(() => new Promise<{ lcp: number; cls: number; js: number }>((done) => { let lcp = 0, cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); setTimeout(() => done({ lcp, cls, js: (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((r) => r.name.endsWith('.js')).reduce((a, r) => a + r.encodedBodySize, 0) }), 800); }));
  console.log(`home page: LCP ${Math.round(v.lcp)} ms, CLS ${v.cls.toFixed(3)}, JavaScript ${Math.round(v.js / 1024)} kB`); expect(v.lcp).toBeLessThan(2500); expect(v.cls).toBeLessThan(0.1); expect(v.js).toBeLessThan(500 * 1024);
});
test('staff charts show their bars and table buttons are not cut off', async ({ page }) => {
  await signUpAdmin(page); await page.goto('/report/shop.example.com?check=1'); await page.getByRole('heading', { name: 'What we could not verify' }).waitFor();
  await page.goto('/admin'); await expect(page.getByRole('listitem').filter({ hasText: 'No warnings found' }).first()).toBeVisible(); await page.goto('/admin/analytics'); await expect(page.locator('.bars .fill').first()).toBeVisible();
  await page.goto('/app/monitors'); await page.getByLabel('Domain', { exact: true }).fill('a-rather-long-name.shop.example.com'); await page.getByRole('button', { name: 'Start monitoring' }).click(); await page.getByRole('button', { name: 'Remove' }).waitFor();
  const [pause, remove, table] = await Promise.all([page.getByRole('button', { name: 'Pause' }).boundingBox(), page.getByRole('button', { name: 'Remove' }).boundingBox(), page.getByRole('region', { name: 'Monitored domains' }).boundingBox()]);
  expect(remove!.x >= pause!.x + pause!.width || remove!.y >= pause!.y + pause!.height).toBe(true); expect(remove!.x + remove!.width).toBeLessThanOrEqual(table!.x + table!.width);
});
test('the brand files named in the page head are really served', async ({ page, request }) => {
  await page.goto('/'); const urls = await page.locator('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="manifest"], meta[property="og:image"], meta[name="twitter:image"]').evaluateAll((l) => l.map((e) => new URL(e.getAttribute('href') ?? e.getAttribute('content')!, location.href).pathname));
  expect(urls).toEqual(expect.arrayContaining(['/favicon.ico', '/icon.svg', '/icons/apple-touch-icon.png', '/manifest.webmanifest', '/og.jpg']));
  const manifest = await (await request.get('/manifest.webmanifest')).json() as { icons: { src: string }[] };
  for (const u of [...urls, ...manifest.icons.map((i) => i.src)]) { const r = await request.get(u); expect(r.status(), u).toBe(200); expect(r.headers()['content-type'], u).toMatch(/^(image\/|application\/manifest\+json)/); }
  await expect(page.getByRole('banner').getByRole('img', { name: 'Search-it' })).toBeVisible();
});
