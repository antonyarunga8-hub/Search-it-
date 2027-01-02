import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { start, type Harness } from '../support/app.ts';
let h: Harness; beforeAll(async () => { h = await start(); }); afterAll(() => h.stop());
const post = (slug: string, body = 'First') => ({ type: 'POST', title: 'Fixture post', slug, body });
describe('content', () => {
  it('needs review and a publisher, and keeps the live version while a new draft is written', async () => {
    const e = await h.user(['USER', 'EDITOR']), a = await h.user(['USER', 'ADMIN']), c = (await h.call('/cms/contents', { cookie: e.cookie, body: post('fixture-post') })).data, move = (who: typeof e, to: string) => h.call(`/cms/contents/${c.id}/transition`, { cookie: who.cookie, body: { to } });
    expect((await move(a, 'PUBLISHED')).data.code).toBe('INVALID_TRANSITION'); await move(e, 'IN_REVIEW'); expect((await move(e, 'APPROVED')).status).toBe(403); await move(a, 'APPROVED'); expect((await h.call('/content/fixture-post')).status).toBe(404); await move(a, 'PUBLISHED'); expect((await h.call('/content/fixture-post')).data.body).toBe('First');
    await h.call(`/cms/contents/${c.id}`, { method: 'PATCH', cookie: e.cookie, body: post('fixture-post', 'Second') }); expect((await h.call('/content/fixture-post')).data.body).toBe('First'); expect((await h.call(`/cms/contents/${c.id}`, { method: 'PATCH', cookie: e.cookie, body: post('other-address') })).data.code).toBe('SLUG_LOCKED');
    await h.call(`/cms/contents/${c.id}/restore/1`, { method: 'POST', cookie: e.cookie }); const d = (await h.call(`/cms/contents/${c.id}`, { cookie: e.cookie })).data; expect([d.body, d.version, d.status]).toEqual(['First', 3, 'DRAFT']);
  });
  it('re-encodes images and refuses anything that is not one', async () => {
    const e = await h.user(['USER', 'EDITOR']), up = async (data: Buffer, type: string, name: string) => { const f = new FormData(); f.set('alt', 'Blue square'); f.set('file', new Blob([new Uint8Array(data)], { type }), name); const r = await fetch(`${h.base}/cms/media`, { method: 'POST', body: f, headers: { cookie: e.cookie, 'x-search-it-client': '1' } }); return { status: r.status, data: await r.json() as any }; };
    const png = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: '#123a6b' } }).withExif({ IFD0: { Copyright: 'hidden-metadata' } }).png().toBuffer(), ok = await up(png, 'image/png', 'a.png'); expect(ok.status).toBe(201); expect(ok.data.width).toBe(1600);
    const r = await fetch(`${h.base}/media/${ok.data.key}`), bytes = Buffer.from(await r.arrayBuffer()); expect(r.headers.get('content-type')).toBe('image/webp'); expect(bytes.includes('hidden-metadata')).toBe(false);
    expect((await up(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'image/png', 'x.png')).status).toBe(400); expect((await up(Buffer.from('<?php echo 1;'), 'image/jpeg', 'x.jpg')).status).toBe(400); expect((await h.call('/media/..%2f..%2f.env')).status).toBe(404);
  });
});
describe('customers', () => {
  it('records real sources, imports with a stated reason and never invents consent', async () => {
    const s = await h.user(['USER', 'SUPPORT']), m = `lead${Date.now()}@example.com`; const r = await h.call('/contact', { body: { name: 'Lead', email: m, message: 'Hello', consent: true } }); expect(r.status).toBe(201); expect((await h.call(`/crm/contacts?q=${m}`, { cookie: s.cookie })).data.items[0]).toMatchObject({ source: 'CONTACT_FORM', marketingConsent: false });
    const csv = `name,email\nA,a${m}\nB,not-an-email\nLead,${m}`; expect((await h.call('/crm/contacts/import', { cookie: s.cookie, body: { csv, lawfulBasis: 'Customers of the event we ran' } })).status).toBe(400); const i = (await h.call('/crm/contacts/import', { cookie: s.cookie, body: { csv, attestation: true, lawfulBasis: 'Customers of the event we ran' } })).data; expect([i.created, i.skipped, i.errors.length]).toEqual([1, 1, 1]);
  });
  it('moves deals, logs history and keeps internal notes private', async () => {
    const s = await h.user(['USER', 'SUPPORT']), u = await h.user(), c = await h.core.db.contact.findUniqueOrThrow({ where: { userId: u.id } }), d = (await h.call('/crm/deals', { cookie: s.cookie, body: { contactId: c.id, title: 'Team plan' } })).data; await h.call(`/crm/deals/${d.id}`, { method: 'PATCH', cookie: s.cookie, body: { stage: 'WON' } }); expect((await h.call(`/crm/contacts/${c.id}`, { cookie: s.cookie })).data.activities.some((a: any) => /WON/.test(a.body))).toBe(true);
    const t = (await h.call('/my/tickets', { cookie: u.cookie, body: { subject: 'Help', body: 'Please' } })).data; await h.call(`/crm/tickets/${t.id}/reply`, { cookie: s.cookie, body: { body: 'staff-only-note', internal: true } }); await h.call(`/crm/tickets/${t.id}/reply`, { cookie: s.cookie, body: { body: 'public answer' } }); const mine = JSON.stringify((await h.call('/my/tickets', { cookie: u.cookie })).data); expect(mine).toContain('public answer'); expect(mine).not.toContain('staff-only-note');
  });
});
describe('marketing', () => {
  it('needs approval before publishing, and again after an edit', async () => {
    const m = await h.user(['USER', 'MARKETER']), a = await h.user(['USER', 'ADMIN']), e = (await h.call('/marketing/calendar', { cookie: m.cookie, body: { date: '2027-03-01', channel: 'LINKEDIN', title: 'T', brief: 'B', audience: 'All' } })).data, p = (who: typeof m, body: object) => h.call(`/marketing/calendar/${e.id}`, { method: 'PATCH', cookie: who.cookie, body });
    expect((await p(m, { status: 'PUBLISHED', publishedUrl: 'https://example.com/p' })).data.code).toBe('APPROVAL_REQUIRED'); expect((await p(m, { status: 'APPROVED' })).status).toBe(403); await p(a, { status: 'APPROVED' }); await p(m, { brief: 'Changed' }); expect((await p(m, { status: 'PUBLISHED', publishedUrl: 'https://example.com/p' })).data.code).toBe('APPROVAL_REQUIRED');
  });
  it('never sends email while delivery is not set up', async () => { const a = await h.user(['USER', 'ADMIN']); await a.elevate(); const c = await h.core.db.campaign.findFirstOrThrow(); expect((await h.call(`/marketing/campaigns/${c.id}/send-email`, { cookie: a.cookie, body: { entryId: 'x' } })).data.code).toBe('EMAIL_NOT_CONFIGURED'); });
  it('has a six-month calendar with sources', async () => { const m = await h.user(['USER', 'MARKETER']), l = (await h.call('/marketing/calendar', { cookie: m.cookie })).data; expect(new Set(l.map((e: any) => e.date.slice(0, 7))).size).toBeGreaterThanOrEqual(6); expect(l.every((e: any) => e.brief.length > 40 || e.title === 'T')).toBe(true); });
  it('counts visits without identifying people', async () => { const before = await h.core.db.metric.aggregate({ _sum: { count: true }, where: { name: 'visit' } }); await h.call('/metrics/visit', { body: { source: '<script>' } }); const rows = await h.core.db.metric.findMany({ where: { name: 'visit' } }); expect(rows.reduce((a, r) => a + r.count, 0)).toBe((before._sum.count ?? 0) + 1); expect(Object.keys(rows[0]!).join()).not.toMatch(/ip|user|agent/i); });
});
describe('AI controls', () => {
  it('a draft changes nothing until a person approves it', async () => {
    const s = await h.user(['USER', 'SUPPORT']), u = await h.user(), c = await h.core.db.contact.findUniqueOrThrow({ where: { userId: u.id } });
    h.core.ai = { id: 'fixture', model: 'fixture-model', complete: async () => ({ data: { rating: 'HIGH', reason: 'Fixture' } as never, model: 'fixture-model', provider: 'fixture', inputTokens: 10, outputTokens: 5, costMicroUsd: 7 }) };
    const d = (await h.call('/ai/proposals', { cookie: s.cookie, body: { kind: 'LEAD_CLASSIFICATION', targetId: c.id } })).data; expect((await h.core.db.contact.findUniqueOrThrow({ where: { id: c.id } })).aiScore).toBeNull(); await h.call(`/ai/proposals/${d.id}/decision`, { cookie: s.cookie, body: { decision: 'APPROVED' } }); expect((await h.core.db.contact.findUniqueOrThrow({ where: { id: c.id } })).aiScore).toBe('HIGH'); expect((await h.call(`/ai/proposals/${d.id}/decision`, { cookie: s.cookie, body: { decision: 'REJECTED' } })).status).toBe(409); expect(await h.core.db.aiUsage.count({ where: { userId: s.id, costMicroUsd: 7 } })).toBe(1);
  });
  it('stops at the monthly budget and the switch', async () => { const a = await h.user(['USER', 'ADMIN']); await a.elevate(); const set = (b: object) => h.call('/admin/settings', { method: 'PATCH', cookie: a.cookie, body: b }); await set({ aiMonthlyBudgetUsd: 0 }); expect((await h.call('/ai/proposals', { cookie: a.cookie, body: { kind: 'ADMIN_SUMMARY' } })).data.code).toBe('AI_BUDGET_REACHED'); await set({ aiEnabled: false }); expect((await h.call('/ai/proposals', { cookie: a.cookie, body: { kind: 'ADMIN_SUMMARY' } })).data.code).toBe('AI_NOT_CONFIGURED'); h.core.ai = null; });
});
