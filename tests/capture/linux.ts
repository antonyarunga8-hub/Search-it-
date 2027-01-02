/** Drives the Linux app through WebDriver (tauri-driver and WebKitWebDriver) and takes pictures of its real window. Usage: node capture/linux.ts <path to search-it> */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { nextCode, operator, ROOT, signIn } from './session.ts';
const b0 = await chromium.launch(); await signIn(await b0.newPage()); await b0.close(); const o = operator();
const out = resolve(ROOT, 'assets/screenshots/desktop/linux'), URL = 'http://127.0.0.1:4444'; mkdirSync(out, { recursive: true });
const driver = spawn('tauri-driver', [], { stdio: 'inherit' }), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function wd(method: string, path: string, body?: unknown): Promise<any> { const r = await fetch(URL + path, { method, ...(body ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) }), j = await r.json() as { value: any }; if (!r.ok) throw new Error(`${path}: ${JSON.stringify(j.value).slice(0, 300)}`); return j.value; }
await sleep(3000);
const { sessionId } = await wd('POST', '/session', { capabilities: { alwaysMatch: { 'tauri:options': { application: resolve(process.argv[2]!) } } } }), s = `/session/${sessionId}`;
async function find(xpath: string, seconds = 30): Promise<string> { for (let i = 0; ; i++) { try { return Object.values(await wd('POST', `${s}/element`, { using: 'xpath', value: xpath }))[0] as string; } catch (e) { if (i >= seconds) throw e; await sleep(1000); } } }
const field = (label: string) => find(`//input[@id=//label[starts-with(normalize-space(.),'${label}')]/@for]`), type = async (id: string, text: string) => wd('POST', `${s}/element/${id}/value`, { text }), press = async (name: string) => wd('POST', `${s}/element/${await find(`//button[normalize-space(.)='${name}']`)}/click`, {});
const shot = (name: string) => { execFileSync('import', ['-window', 'root', '-quality', '86', resolve(out, `${name}.jpg`)]); console.log(name); };
try {
  const email = await field('Email'); await sleep(2000); shot('01-sign-in');
  await type(email, o.email); await type(await field('Password'), o.password); await press('Sign in'); await type(await field('Code'), await nextCode(o)); await press('Confirm');
  await find("//button[normalize-space(.)='Sign out']", 60); await sleep(3000); shot('02-dashboard'); console.log('signed in');
  await type(await find('//main//input'), 'wikipedia.org\uE007'); await find("//h2[normalize-space(.)='What we could not verify']", 90); await sleep(1500); shot('03-report'); console.log('report shown');
} catch (e) { const body = Object.values(await wd('POST', `${s}/element`, { using: 'xpath', value: '//body' }))[0] as string; console.error('The window shows:', (await wd('GET', `${s}/element/${body}/text`)).slice(0, 400)); throw e; } finally { await wd('DELETE', s).catch(() => undefined); driver.kill(); }
