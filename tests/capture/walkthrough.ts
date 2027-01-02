/** Records a walkthrough of a running installation as WebM. Captions are added on top of the real pages. Usage: pnpm --filter @search-it/tests run capture:video */
import { chromium, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { mkdirSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, signIn, SITE } from './session.ts';
const OUT = resolve(ROOT, 'docs/video'); mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(), size = { width: 1280, height: 720 };
const prep = await browser.newContext(), p0 = await prep.newPage(); await signIn(p0); const state = await prep.storageState(); await prep.close();
const ctx = await browser.newContext({ viewport: size, recordVideo: { dir: resolve(ROOT, '.local/video'), size }, colorScheme: 'light' }), page = await ctx.newPage();
const t0 = Date.now(), chapters: string[] = [];
const wait = (s: number) => page.waitForTimeout(s * 1000);
const caption = (p: Page, text: string) => p.evaluate((t) => { let b = document.getElementById('cap'); if (!b) { b = document.createElement('div'); b.id = 'cap'; b.setAttribute('popover', 'manual'); b.style.cssText = 'position:fixed;inset:auto 0 0 0;margin:0;width:100%;max-width:none;border:0;padding:14px 28px;background:#0b1626;color:#fff;font:600 20px/1.4 system-ui;'; document.body.append(b); } b.textContent = t; (b as HTMLElement).hidePopover?.(); (b as HTMLElement).showPopover?.(); }, text);
async function scene(title: string, path: string | null, seconds = 4, scroll = 0) { const s = Math.round((Date.now() - t0) / 1000); chapters.push(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} ${title}`); if (path) { await page.goto(SITE + path); await page.waitForLoadState('networkidle'); } await caption(page, title); await wait(seconds); for (let i = 0; i < scroll; i++) { await page.mouse.wheel(0, 420); await wait(1.6); } }
await scene('Search-it: see who is really behind a web address', '/', 5);
await page.getByRole('textbox').first().pressSequentially('https://paypal.com.account-check.net/login', { delay: 45 }); await caption(page, 'The marked part is the domain that really controls the page'); await wait(5);
await page.getByRole('textbox').first().fill(''); await page.getByRole('textbox').first().pressSequentially('wikipedia.org', { delay: 70 }); await page.keyboard.press('Enter'); await page.waitForURL('**/report/**'); await scene('A live check: DNS, registration, certificate, page and reputation', null, 3); await page.getByRole('heading', { name: 'What we could not verify' }).waitFor({ timeout: 90_000 }); await caption(page, 'Every result lists its sources, times and limits'); await wait(3); for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 420); await wait(1.6); }
await scene('A public test domain that security sources list on purpose', '/report/malware.testcategory.com', 4, 2);
await scene('Create an account', '/register', 3);
const email = `walkthrough-${randomBytes(3).toString('hex')}@search-it.local`; await page.getByLabel('Name').fill('Walkthrough'); await page.getByLabel('Email', { exact: true }).fill(email); await page.getByLabel('Password').fill(randomBytes(15).toString('base64url')); await wait(2); await page.getByRole('button', { name: 'Create account' }).click(); await page.waitForURL('**/app'); await page.waitForLoadState('networkidle'); await scene('The user dashboard', null, 4);
await scene('Monitoring repeats the check and raises alerts', '/app/monitors', 3); await page.getByLabel('Domain', { exact: true }).fill('wikipedia.org'); await page.getByRole('button', { name: 'Start monitoring' }).click(); await wait(4);
await scene('The assistant. AI is not connected here, so it searches the help pages and says so', '/app/assistant', 2); await page.getByRole('textbox').first().fill('How do I monitor a domain?'); await page.getByRole('button', { name: 'Ask', exact: true }).click(); await wait(4);
await scene('Plans and payment methods. No provider is connected on this installation', '/app/billing', 4, 2); await scene('Account security and personal data', '/app/settings', 3, 3);
await ctx.clearCookies(); await ctx.addCookies(state.cookies);
await scene('Staff area: operations overview', '/admin', 4, 1); await scene('CRM: contacts come only from real sign-ups, requests or approved imports', '/admin/crm', 5); await scene('Content: drafts need review and approval', '/admin/cms', 4); await page.locator('a[href^="/admin/cms/"]:not([href$="new"])').first().click(); await page.waitForURL(/cms\/\w+/); await page.waitForLoadState('networkidle'); await caption(page, 'The editor keeps every version'); await wait(4);
await scene('Marketing: a researched six-month calendar awaiting approval', '/admin/marketing', 4, 3); await scene('Analytics from this installation', '/admin/analytics', 4, 2); await scene('Billing operations, providers and webhooks', '/admin/billing', 4, 2); await scene('Security centre', '/admin/security', 4, 1);
await scene('Audit log', '/admin/audit', 2); await page.getByRole('button', { name: 'Check the chain' }).click(); await wait(1); await caption(page, 'The chain is verified from the first entry'); await wait(4); await scene('Integrations show their true state', '/admin/system', 4, 3);
await page.setViewportSize({ width: 390, height: 720 }); await scene('The same site on a phone. Desktop and mobile apps use the same API', '/report/wikipedia.org', 4, 3); await page.setViewportSize(size); await scene('No report can prove that a website is safe. Search-it shows the evidence', '/methodology', 5);
await ctx.close(); renameSync(await page.video()!.path(), resolve(OUT, 'search-it-walkthrough.webm')); await browser.close(); console.log(chapters.join('\n'));
