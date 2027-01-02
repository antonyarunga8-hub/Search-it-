import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openApi } from '@search-it/api';
import { verifyAuditChain } from '@search-it/database';
import { start, type Harness } from '../support/app.ts';
let h: Harness; beforeAll(async () => { h = await start(); }); afterAll(() => h.stop());
describe('audit log', () => {
  it('cannot be edited or deleted through the database', async () => { await h.user(); await expect(h.core.db.$executeRawUnsafe(`UPDATE "AuditEvent" SET "actor" = 'x'`)).rejects.toThrow(); await expect(h.core.db.$executeRawUnsafe(`DELETE FROM "AuditEvent"`)).rejects.toThrow(); });
  it('stays in order under parallel writes', async () => { await Promise.all(Array.from({ length: 25 }, (_, i) => h.core.audit({ id: null, email: 'test' }, 'parallel', String(i), { i }))); expect((await verifyAuditChain(h.core.db, h.core.auditKey)).valid).toBe(true); });
  it('shows tampering even when someone disables the database protection', async () => {
    const db = h.core.db, a = await h.user(['USER', 'ADMIN']), row = await db.auditEvent.findFirstOrThrow({ where: { action: 'parallel' } }); await db.$executeRawUnsafe('ALTER TABLE "AuditEvent" DISABLE TRIGGER USER'); await db.auditEvent.update({ where: { seq: row.seq }, data: { actor: 'someone else' } });
    expect((await h.call('/admin/audit/verify', { method: 'POST', cookie: a.cookie })).data).toMatchObject({ valid: false, brokenAt: row.seq }); await db.auditEvent.update({ where: { seq: row.seq }, data: { actor: row.actor } }); await db.$executeRawUnsafe('ALTER TABLE "AuditEvent" ENABLE TRIGGER USER'); expect((await verifyAuditChain(db, h.core.auditKey)).valid).toBe(true);
  });
});
it('the database refuses impossible amounts', async () => { const u = await h.user(); await expect(h.core.db.invoice.create({ data: { number: 'X-1', userId: u.id, planId: 'PRO', amountMinor: -5, currency: 'USD', livemode: false, dueAt: new Date() } })).rejects.toThrow(); });
describe('API description', () => {
  it('lists every route with a summary, and every route it lists exists', async () => {
    const doc = openApi(h.app) as any, paths = Object.entries(doc.paths) as [string, Record<string, any>][]; expect(paths.length).toBeGreaterThan(90); const missing: string[] = [];
    for (const [p, ops] of paths) for (const [m, op] of Object.entries(ops)) { expect(op.summary, `${m} ${p}`).toBeTruthy(); const r = await h.call(p.replace(/^\/api/, '').replace(/\{\w+\}/g, 'zz'), { method: m.toUpperCase(), ...(m === 'get' || m === 'delete' ? {} : { body: {} }) }); if (r.status === 404 && /Cannot (GET|POST|PATCH|DELETE)/.test(JSON.stringify(r.data))) missing.push(`${m} ${p}`); if (r.status >= 500 && r.status !== 503) missing.push(`${m} ${p} gave ${r.status}`); }
    expect(missing).toEqual([]);
  });
  it('only the intended routes work without signing in', async () => {
    const doc = openApi(h.app) as any, open: string[] = []; for (const [p, ops] of Object.entries(doc.paths) as [string, object][]) for (const m of Object.keys(ops)) { const r = await h.call(p.replace(/^\/api/, '').replace(/\{\w+\}/g, 'zz'), { method: m.toUpperCase(), ...(m === 'get' || m === 'delete' ? {} : { body: {} }) }); if (r.status !== 401) open.push(`${m} ${p}`); }
    expect(open.sort()).toEqual(['get /api/ai/explain/{domain}', 'get /api/auth/status', 'get /api/content', 'get /api/content/{slug}', 'get /api/directory', 'get /api/health', 'get /api/media/{key}', 'get /api/plans', 'get /api/reports/{domain}', 'get /api/reports/{domain}/history', 'get /api/search', 'post /api/ai/ask', 'post /api/auth/forgot', 'post /api/auth/login', 'post /api/auth/register', 'post /api/auth/reset', 'post /api/auth/verify-email', 'post /api/contact', 'post /api/metrics/visit', 'post /api/search/natural', 'post /api/verify', 'post /api/webhooks/mpesa/{secret}', 'post /api/webhooks/paypal', 'post /api/webhooks/stripe'].sort());
  });
});
it('reports the true state of every integration', async () => { const a = await h.user(['USER', 'ADMIN']), l = (await h.call('/admin/integrations', { cookie: a.cookie })).data as { id: string; state: string }[], s = (id: string) => l.find((x) => x.id === id)?.state; expect(s('ai.anthropic')).toBe('NOT_CONFIGURED'); expect(s('email.smtp')).toBe('NOT_CONFIGURED'); expect(s('payments.payoneer')).toBe('UNAVAILABLE'); expect(s('payments.stripe')).toBe('READY_SANDBOX'); });
it('exports are protected, audited and safe to open', async () => { const a = await h.user(['USER', 'ADMIN']); expect((await h.call('/admin/export/contacts', { cookie: a.cookie })).data.code).toBe('CONFIRMATION_REQUIRED'); await a.elevate(); const r = await h.call('/admin/export/contacts', { cookie: a.cookie }); expect(r.headers.get('content-type')).toContain('text/csv'); expect(r.data).toContain('lawfulBasis'); expect(await h.core.db.auditEvent.count({ where: { action: 'data.exported', actorId: a.id } })).toBe(1); });
it('common requests are quick', async () => { const times: number[] = []; for (let i = 0; i < 40; i++) { const t = performance.now(); await h.call('/search?q=example'); times.push(performance.now() - t); } times.sort((a, b) => a - b); expect(times[Math.floor(times.length * 0.95)]!).toBeLessThan(500); });
