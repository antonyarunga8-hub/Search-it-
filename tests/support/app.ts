import './env.ts';
import { createApp } from '@search-it/api';
import { Core } from '@search-it/api/core';
import { totpAt, totpStep, sha256 } from '@search-it/api/crypto';
import type { Role } from '@search-it/contracts';
import { report } from './fixtures.ts';
export const PASSWORD = 'violet harbour tractor 42';
let n = 0;
export async function start(port = 0) {
  const app = await createApp({ quiet: true }); await app.listen(port, '127.0.0.1'); const base = `${await app.getUrl()}/api`, core = app.get(Core);
  // Checks are replaced, so no test contacts a live website.
  core.verify = (async (db: typeof core.db, host: string, o: { userId?: string | null; trigger: string }) => {
    const r = report(host), d = await db.domain.upsert({ where: { name: r.domain }, create: { name: r.domain, registrable: r.registrableDomain, suffix: r.registrableDomain.split('.').slice(1).join('.'), risk: r.risk, lastCheckedAt: new Date(), title: r.metadata.title ?? null }, update: { lastCheckedAt: new Date() } });
    const v = await db.verification.create({ data: { domainId: d.id, userId: o.userId ?? null, trigger: o.trigger, risk: r.risk, engineVersion: r.engineVersion, report: r as never, startedAt: new Date(), completedAt: new Date() } }); return { id: v.id, report: r };
  }) as typeof core.verify;
  async function call(path: string, o: { method?: string; body?: unknown; raw?: string; cookie?: string; token?: string; headers?: Record<string, string | null>; ip?: string } = {}) {
    const h: Record<string, string | null> = { 'x-search-it-client': '1', 'x-forwarded-for': o.ip ?? `198.51.100.${(n++ % 250) + 1}`, ...(o.body !== undefined || o.raw !== undefined ? { 'content-type': 'application/json' } : {}), ...(o.cookie ? { cookie: o.cookie } : {}), ...(o.token ? { authorization: `Bearer ${o.token}` } : {}), ...o.headers };
    const r = await fetch(base + path, { method: o.method ?? (o.body !== undefined || o.raw !== undefined ? 'POST' : 'GET'), headers: Object.fromEntries(Object.entries(h).filter(([, v]) => v !== null)) as Record<string, string>, body: o.raw ?? (o.body !== undefined ? JSON.stringify(o.body) : undefined) });
    const t = await r.text(); let data: any = t; try { data = JSON.parse(t); } catch { /* text */ } return { status: r.status, data, headers: r.headers, cookie: r.headers.getSetCookie()[0]?.split(';')[0] ?? '' };
  }
  async function user(roles: Role[] = ['USER'], o: { mfa?: boolean } = {}) {
    const email = `person${++n}-${Date.now()}@example.com`; const reg = await call('/auth/register', { body: { email, name: 'Test Person', password: PASSWORD } }); if (reg.status !== 201) throw new Error(JSON.stringify(reg.data));
    const u = await core.db.user.update({ where: { email }, data: { roles } }); const cookie = (await call('/auth/login', { body: { email, password: PASSWORD } })).cookie; let secret = '';
    if (o.mfa ?? roles.length > 1) { secret = (await call('/auth/mfa/setup', { method: 'POST', cookie })).data.secret; const r = await call('/auth/mfa/enable', { cookie, body: { code: totpAt(secret, totpStep()) } }); if (r.status !== 201) throw new Error(JSON.stringify(r.data)); }
    /** Confirms identity the way the app does, without waiting 30 seconds for the next code. */
    const elevate = async () => { await core.db.user.update({ where: { id: u.id }, data: { mfaLastStep: 0 } }); return call('/auth/elevate', { cookie, body: { code: totpAt(secret, totpStep()) } }); };
    return { id: u.id, email, cookie, secret, elevate };
  }
  return { app, core, call, user, base, sha256, stop: () => app.close() };
}
export type Harness = Awaited<ReturnType<typeof start>>;
