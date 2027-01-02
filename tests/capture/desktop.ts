/** Drives a Windows build made with desktop-debug.json, which opens a local debugging port: signs in, checks a domain, and confirms the session survives a restart. Usage: node capture/desktop.ts <path to search-it.exe> */
import { chromium, type Browser } from '@playwright/test';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { nextCode, operator, ROOT, signIn } from './session.ts';
const PORT = 9333, exe = process.argv[2]!;
// The operator needs two-step verification first, which is set up once on the website.
const b0 = await chromium.launch(); await signIn(await b0.newPage()); await b0.close(); const o = operator();
async function start(): Promise<[ChildProcess, Browser]> {
  const c = spawn(exe); let why = '';
  c.stderr.on('data', (d) => { why += String(d); }); c.on('error', (e) => { why += e.message; });
  for (let i = 0; i < 120 && c.exitCode === null; i++) { try { return [c, await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`)]; } catch (e) { if (i === 119) why += (e as Error).message.slice(0, 300); await new Promise((r) => setTimeout(r, 1000)); } }
  const views = execFileSync('tasklist', { encoding: 'utf8' }).split('\n').filter((l) => /webview|search-it/i.test(l)).length; c.kill(); throw new Error(`The app window did not open. Exit code ${c.exitCode}, ${views} app processes. ${why}`);
}
/** The page can be listed a moment after the debugging port opens. */
async function firstPage(b: Browser) { for (let i = 0; i < 60; i++) { const p = b.contexts()[0]?.pages()[0]; if (p) return p; await new Promise((r) => setTimeout(r, 1000)); } throw new Error('The app opened without a page.'); }
const stop = async (c: ChildProcess, b: Browser) => { await b.close(); const gone = new Promise((r) => c.once('exit', r)); c.kill(); await gone; await new Promise((r) => setTimeout(r, 2000)); };
const out = resolve(ROOT, 'assets/screenshots/desktop/windows'); mkdirSync(out, { recursive: true });
let [app, browser] = await start();
try {
  let page = await firstPage(browser); await page.waitForURL(/login/); await page.waitForTimeout(2000); console.log('origin', await page.evaluate(() => location.origin));
  await page.getByLabel('Email').fill(o.email); await page.getByLabel('Password').fill(o.password); await page.getByRole('button', { name: 'Sign in' }).click(); await page.getByLabel('Code').fill(await nextCode(o)); await page.getByRole('button', { name: 'Confirm' }).click();
  await page.getByRole('heading', { level: 1 }).first().waitFor(); await page.waitForTimeout(2500); console.log('signed in:', await page.getByRole('heading', { level: 1 }).first().innerText()); await page.screenshot({ path: resolve(out, '01-dashboard.jpg'), type: 'jpeg', quality: 84 });
  const f = page.getByRole('textbox').first(); await f.fill('wikipedia.org'); await f.press('Enter'); await page.getByRole('heading', { name: 'What we could not verify' }).waitFor({ timeout: 90_000 }); await page.screenshot({ path: resolve(out, '02-report.jpg'), type: 'jpeg', quality: 84 }); console.log('report shown');
  await stop(app, browser); [app, browser] = await start(); page = await firstPage(browser); await page.getByRole('button', { name: 'Sign out' }).waitFor({ timeout: 60_000 }); console.log('session survived a restart');
  await page.getByRole('button', { name: 'Sign out' }).click(); await page.getByLabel('Password').waitFor(); console.log('signed out');
} finally { await stop(app, browser); }
