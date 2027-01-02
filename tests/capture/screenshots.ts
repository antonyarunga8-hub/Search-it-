/** Takes JPEG screenshots of a running installation. Every result shown comes from a live check. Usage: pnpm --filter @search-it/tests run capture:screenshots */
import { chromium, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { copyFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { FEATURED, LIBRARY } from './library.ts';
import { call, operator, ROOT, signIn, SITE } from './session.ts';
const OUT = resolve(ROOT, 'assets/screenshots');
const browser = await chromium.launch(), view = { viewport: { width: 1360, height: 850 }, colorScheme: 'light', reducedMotion: 'reduce' } as const, ctx = await browser.newContext(view), page = await ctx.newPage();
async function shot(p: Page, name: string, full = false) {
  if (!LIBRARY[name]) throw new Error(`${name} is not in library.ts`);
  await p.waitForLoadState('networkidle'); await p.locator('[aria-busy="true"]').first().waitFor({ state: 'detached', timeout: 60_000 }).catch(() => undefined); await p.waitForTimeout(250);
  mkdirSync(resolve(OUT, name, '..'), { recursive: true }); await p.screenshot({ path: resolve(OUT, name + '.jpg'), type: 'jpeg', quality: 84, fullPage: full }); console.log(name);
}
const open = (path: string) => page.goto(SITE + path), tab = async (name: string) => { await page.getByRole('tab', { name }).click(); await page.waitForTimeout(400); };

// A new visitor signs up
const guest = await browser.newContext(view), g = await guest.newPage();
await g.goto(`${SITE}/register`); await shot(g, 'web/13-registration'); await g.goto(`${SITE}/login`); await shot(g, 'web/14-sign-in');
await g.goto(`${SITE}/register`); await g.getByLabel('Name').fill('New visitor'); await g.getByLabel('Email', { exact: true }).fill('visitor@search-it.local'); await g.getByLabel('Password').fill(randomBytes(15).toString('base64url')); await g.getByRole('button', { name: 'Create account' }).click(); await g.waitForURL('**/app'); await shot(g, 'web/16-first-dashboard'); await guest.close();

await signIn(page);
// Live checks. Some are public test domains that security sources list on purpose.
for (const d of ['wikipedia.org', 'github.com', 'safaricom.co.ke', 'kra.go.ke', 'expired.badssl.com', 'malware.testcategory.com', 'paypa1.com']) { const r = await call(page, '/verify', { input: d }); console.log(`  checked ${d}: ${r?.report?.risk ?? JSON.stringify(r)}`); }
for (const [domain, intervalHours] of [['wikipedia.org', 24], ['safaricom.co.ke', 24], ['expired.badssl.com', 168]] as const) await call(page, '/my/monitors', { domain, intervalHours });

await open('/'); await shot(page, 'web/01-homepage'); await page.getByRole('textbox').first().fill('https://paypal.com.account-check.net/login'); await shot(page, 'web/02-address-check');
await open('/report/wikipedia.org'); await shot(page, 'web/03-verification-report'); await shot(page, 'web/04-intelligence-report', true);
await page.locator('#technical details summary').first().click(); await page.locator('#technical').scrollIntoViewIfNeeded(); await page.locator('#technical').evaluate((e) => e.scrollIntoView({ block: 'start' })); await shot(page, 'web/06-evidence-details');
await open('/report/malware.testcategory.com'); await shot(page, 'web/05-risk-explanation');
for (const [path, name] of [['/search?q=org', '07-search-results'], ['/directory', '08-directory'], ['/methodology', '09-methodology'], ['/pricing', '10-plans'], ['/help', '11-help'], ['/contact', '12-contact'], ['/app', '17-dashboard'], ['/app/history', '18-check-history'], ['/app/monitors', '19-monitoring'], ['/app/alerts', '20-alerts']] as const) { await open(path); await shot(page, `web/${name}`); }
await tab('Account messages'); await shot(page, 'web/21-messages');
await call(page, '/my/domains', { domain: 'example.com' }); await open('/app/domains'); await shot(page, 'web/22-my-domains');
await open('/app/assistant'); await page.getByRole('textbox').first().fill('How do I monitor a domain?'); await page.getByRole('button', { name: 'Ask', exact: true }).click(); await page.waitForTimeout(2500); await shot(page, 'web/23-assistant');
await open('/app/billing'); await shot(page, 'web/24-subscription-and-billing', true); await open('/app/business'); await shot(page, 'web/25-business-tools'); await open('/app/support'); await shot(page, 'web/26-support'); await open('/app/settings'); await shot(page, 'web/27-account-settings');
await page.locator('#security').evaluate((e) => e.scrollIntoView({ block: 'start' })); await shot(page, 'security/04-two-step-and-devices');

for (const [path, names] of [
  ['/admin', { '': 'admin/01-overview' }], ['/admin/reviews', { '': 'admin/04-reviews', 'All checks': 'admin/05-all-checks' }], ['/admin/monitoring', { '': 'admin/06-monitoring' }], ['/admin/analytics', { '': 'admin/07-analytics' }], ['/admin/ai', { '': 'admin/08-ai-drafts' }],
  ['/admin/crm', { '': 'admin/09-crm-contacts', Pipeline: 'admin/10-crm-pipeline', Support: 'admin/11-crm-support', Segments: 'admin/12-crm-segments' }], ['/admin/cms', { '': 'admin/14-cms' }],
  ['/admin/billing', { '': 'admin/17-plans-and-providers', Payments: 'admin/18-transactions', 'Unpaid and transfers': 'admin/19-invoices-and-transfers' }], ['/admin/system', { '': 'admin/20-integrations', 'Background jobs': 'admin/21-background-jobs', Settings: 'admin/22-settings' }],
  ['/admin/security', { '': 'security/01-security-centre', Incidents: 'security/02-incidents' }], ['/admin/marketing', { '': 'marketing/01-calendar', Campaigns: 'marketing/02-campaigns', Research: 'marketing/03-research', Performance: 'marketing/04-performance' }],
] as [string, Record<string, string>][]) { await open(path); for (const [t, name] of Object.entries(names)) { if (t) await tab(t); await shot(page, name); } }
await open('/admin/users'); await shot(page, 'admin/02-accounts'); await page.getByRole('button', { name: 'Roles' }).first().click(); await shot(page, 'admin/03-roles');
await open('/admin/audit'); await page.getByRole('button', { name: 'Check the chain' }).click(); await page.waitForTimeout(1500); await shot(page, 'security/03-audit-log');
await open('/admin/crm'); await page.locator('a[href^="/admin/crm/"]').first().click(); await page.waitForURL(/crm\/\w+/); await shot(page, 'admin/13-crm-contact');
await open('/admin/cms'); await page.locator('a[href^="/admin/cms/"]:not([href$="new"])').first().click(); await page.waitForURL(/cms\/\w+/); await shot(page, 'admin/15-cms-editor'); await tab('Preview'); await shot(page, 'admin/16-cms-preview');

// The logo on each background
await open('/methodology'); await shot(page, 'brand/01-light'); await open('/admin/system'); await shot(page, 'brand/03-staff-menu'); await open('/this-page-does-not-exist'); await shot(page, 'brand/04-error-page');
await open('/report/wikipedia.org'); await page.emulateMedia({ media: 'print' }); await shot(page, 'brand/05-printed-report'); await page.emulateMedia({ media: 'screen' });
const dark = await browser.newContext({ ...view, colorScheme: 'dark' }), d = await dark.newPage(); await d.goto(`${SITE}/report/wikipedia.org`); await shot(d, 'web/28-dark-theme'); await d.goto(SITE); await shot(d, 'brand/02-dark');
const o = operator(); await d.goto(`${SITE}/login`); await d.emulateMedia({ colorScheme: 'light' }); await d.getByLabel('Email').fill(o.email); await d.getByLabel('Password').fill(o.password); await d.getByRole('button', { name: 'Sign in' }).click(); await d.getByLabel('Code').waitFor(); await shot(d, 'web/15-sign-in-code');
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), m = await phone.newPage(); await m.goto(SITE); await shot(m, 'web/29-phone-homepage'); await m.goto(`${SITE}/report/wikipedia.org`); await shot(m, 'web/30-phone-report');
await browser.close();
const top = resolve(ROOT, 'docs/screenshots/featured'); mkdirSync(top, { recursive: true }); for (const [to, from] of Object.entries(FEATURED)) copyFileSync(resolve(OUT, `${from}.jpg`), resolve(top, `${to}.jpg`));
