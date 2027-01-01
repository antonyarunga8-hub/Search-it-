/** Takes JPEG screenshots of a running installation. Every result shown comes from a live check. Usage: pnpm --filter @search-it/tests run capture:screenshots */
import { chromium, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { call, ROOT, signIn, SITE } from './session.ts';
const OUT = resolve(ROOT, 'docs/screenshots');
const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1360, height: 850 }, colorScheme: 'light', reducedMotion: 'reduce' }), page = await ctx.newPage();
const shot = async (p: Page, name: string, full = false) => { await p.waitForLoadState('networkidle'); await p.locator('[aria-busy="true"]').first().waitFor({ state: 'detached', timeout: 60_000 }).catch(() => undefined); mkdirSync(resolve(OUT, name, '..'), { recursive: true }); await p.screenshot({ path: resolve(OUT, name + '.jpg'), type: 'jpeg', quality: 86, fullPage: full }); console.log(name); };
const open = (path: string) => page.goto(SITE + path);
await signIn(page);
// Live checks. Some are public test domains that security sources list on purpose.
for (const d of ['wikipedia.org', 'github.com', 'safaricom.co.ke', 'kra.go.ke', 'expired.badssl.com', 'malware.testcategory.com', 'paypa1.com']) { const r = await call(page, '/verify', { input: d }); console.log(`  checked ${d}: ${r?.report?.risk ?? JSON.stringify(r)}`); }
for (const [domain, intervalHours] of [['wikipedia.org', 24], ['safaricom.co.ke', 24], ['expired.badssl.com', 168]] as const) await call(page, '/my/monitors', { domain, intervalHours });
await open('/'); await shot(page, 'public/01-homepage');
await page.getByRole('textbox').first().fill('https://paypal.com.account-check.net/login'); await shot(page, 'public/02-domain-search');
await open('/report/wikipedia.org'); await shot(page, 'public/03-verification-report'); await shot(page, 'public/04-website-intelligence-full', true);
await open('/report/malware.testcategory.com'); await shot(page, 'public/05-high-risk-report');
await open('/search?q=org'); await shot(page, 'public/06-search-results');
await open('/methodology'); await shot(page, 'public/07-methodology'); await open('/pricing'); await shot(page, 'public/08-plans');
await open('/app'); await shot(page, 'user/01-dashboard'); await open('/app/monitors'); await shot(page, 'user/02-monitoring');
await open('/app/assistant'); await page.getByRole('textbox').first().fill('How do I monitor a domain?'); await page.getByRole('button', { name: 'Ask', exact: true }).click(); await page.waitForTimeout(2500); await shot(page, 'user/03-assistant');
await open('/app/billing'); await shot(page, 'user/04-subscription-and-payment-methods', true); await open('/app/settings'); await shot(page, 'user/05-account-security');
for (const [path, name] of [['/admin', '01-admin-dashboard'], ['/admin/crm', '02-crm'], ['/admin/cms', '03-cms'], ['/admin/marketing', '04-marketing-calendar'], ['/admin/analytics', '05-analytics'], ['/admin/billing', '06-billing-and-providers'], ['/admin/security', '07-security-centre'], ['/admin/audit', '08-audit-trail'], ['/admin/system', '09-integrations-and-jobs'], ['/admin/reviews', '10-reviews'], ['/admin/users', '11-accounts']] as const) { await open(path); if (name === '08-audit-trail') { await page.getByRole('button', { name: /verify/i }).first().click(); await page.waitForTimeout(1500); } await shot(page, `staff/${name}`); }
await open('/admin/cms'); await page.locator('a[href^="/admin/cms/"]:not([href$="new"])').first().click(); await page.waitForURL(/cms\/\w+/); await shot(page, 'staff/12-cms-editor');
const dark = await browser.newContext({ viewport: { width: 1360, height: 850 }, colorScheme: 'dark', reducedMotion: 'reduce' }), d = await dark.newPage(); await d.goto(`${SITE}/report/wikipedia.org`); await shot(d, 'public/09-dark-theme');
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), m = await phone.newPage(); await m.goto(SITE); await shot(m, 'mobile/01-website-on-a-phone');
if (process.env.EXPO_WEB) { await m.goto(process.env.EXPO_WEB); await m.getByRole('textbox').first().waitFor(); await shot(m, 'mobile/02-app-check'); await m.getByRole('textbox').first().fill('wikipedia.org'); await m.getByRole('button', { name: 'Check address' }).click(); await m.getByText('What we could not verify').waitFor({ timeout: 60_000 }); await shot(m, 'mobile/03-app-report'); }
await browser.close();
