import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ROLES, schemas } from '@search-it/contracts';
import { totpAt, totpStep } from '@search-it/api/crypto';
import { PASSWORD, start, type Harness } from '../support/app.ts';
let h: Harness; beforeAll(async () => { h = await start(); }); afterAll(() => h.stop());
describe('sign-in', () => {
  it('stores only a hash of the password and session token', async () => { const u = await h.user(), row = await h.core.db.user.findUniqueOrThrow({ where: { id: u.id } }), s = await h.core.db.session.findFirstOrThrow({ where: { userId: u.id } }), token = u.cookie.split('=')[1]!; expect(row.passwordHash).toMatch(/^\$argon2id\$/); expect(s.tokenHash).not.toBe(token); expect(s.tokenHash).toBe(h.sha256(token)); });
  it('sets a protected cookie', async () => { const u = await h.user(), r = await h.call('/auth/login', { body: { email: u.email, password: PASSWORD } }); expect(r.headers.get('set-cookie')).toMatch(/HttpOnly/i); expect(r.headers.get('set-cookie')).toMatch(/SameSite=Lax/i); });
  it('gives the same answer for a wrong password and an unknown person', async () => { const u = await h.user(), a = await h.call('/auth/login', { body: { email: u.email, password: 'wrong wrong wrong' } }), b = await h.call('/auth/login', { body: { email: 'nobody@example.com', password: 'wrong wrong wrong' } }); expect([a.status, a.data.message]).toEqual([b.status, b.data.message]); expect(a.status).toBe(401); });
  it('locks after eight failures, even for the right password', async () => { const u = await h.user(); for (let i = 0; i < 8; i++) await h.call('/auth/login', { body: { email: u.email, password: 'bad bad bad bad' } }); const r = await h.call('/auth/login', { body: { email: u.email, password: PASSWORD } }); expect([r.status, r.data.code]).toEqual([429, 'ACCOUNT_LOCKED']); expect(await h.core.db.securityEvent.count({ where: { userId: u.id, kind: 'ACCOUNT_LOCKED' } })).toBe(1); });
  it.each(['short', 'password123456', 'aaaaaaaaaaaaaaaa'])('refuses the weak password %s', async (password) => expect((await h.call('/auth/register', { body: { email: `w${Math.random()}@example.com`, name: 'W', password } })).status).toBe(400));
  it('sign-out ends the session on the server', async () => { const u = await h.user(); await h.call('/auth/logout', { method: 'POST', cookie: u.cookie }); expect((await h.call('/auth/me', { cookie: u.cookie })).status).toBe(401); });
  it('limits repeated sign-ups from one address', async () => { const codes: number[] = []; for (let i = 0; i < 6; i++) codes.push((await h.call('/auth/register', { ip: '203.0.113.9', body: { email: `r${i}-${Date.now()}@example.com`, name: 'R', password: PASSWORD } })).status); expect(codes.slice(0, 5).every((c) => c === 201)).toBe(true); expect(codes[5]).toBe(429); });
  it('says when email is not set up instead of pretending to send', async () => { const r = await h.call('/auth/forgot', { body: { email: 'a@example.com' } }); expect([r.status, r.data.code]).toEqual([503, 'EMAIL_NOT_CONFIGURED']); });
});
describe('two-step verification', () => {
  it('asks for a code, refuses a used one, and accepts a recovery code once', async () => {
    const u = await h.user(['USER'], { mfa: true }), cred = { email: u.email, password: PASSWORD }; expect((await h.call('/auth/login', { body: cred })).data).toEqual({ mfaRequired: true });
    expect((await h.call('/auth/login', { body: { ...cred, code: totpAt(u.secret, totpStep()) } })).data.code).toBe('BAD_CODE');
    await h.core.db.user.update({ where: { id: u.id }, data: { recoveryCodes: [h.sha256('RECOVER123')] } }); expect((await h.call('/auth/login', { body: { ...cred, code: 'recover123' } })).status).toBe(201); expect((await h.call('/auth/login', { body: { ...cred, code: 'recover123' } })).status).toBe(401);
  });
  it('keeps staff without it out of the staff area', async () => { const u = await h.user(['USER', 'ADMIN'], { mfa: false }), r = await h.call('/admin/overview', { cookie: u.cookie }); expect([r.status, r.data.code]).toEqual([403, 'MFA_REQUIRED']); });
  it('cannot be turned off by staff', async () => { const u = await h.user(['USER', 'SUPPORT']); expect((await h.call('/auth/mfa/disable', { cookie: u.cookie, body: { password: PASSWORD, code: '123456' } })).data.code).toBe('MFA_MANDATORY'); });
  it('asks for a fresh code before sensitive actions', async () => { const a = await h.user(['USER', 'ADMIN']), t = await h.user(), body = { roles: ['USER', 'EDITOR'] }; expect((await h.call(`/admin/users/${t.id}/roles`, { method: 'PATCH', cookie: a.cookie, body })).data.code).toBe('CONFIRMATION_REQUIRED'); expect((await a.elevate()).status).toBe(201); expect((await h.call(`/admin/users/${t.id}/roles`, { method: 'PATCH', cookie: a.cookie, body })).status).toBe(200); expect((await h.call('/auth/me', { cookie: t.cookie })).status).toBe(401); });
});
describe('request forgery', () => {
  it('refuses a cookie request without the client header', async () => { const u = await h.user(); expect((await h.call('/auth/logout', { method: 'POST', cookie: u.cookie, headers: { 'x-search-it-client': null } })).status).toBe(403); });
  it('refuses another origin', async () => { const u = await h.user(); expect((await h.call('/auth/logout', { method: 'POST', cookie: u.cookie, headers: { origin: 'https://evil.example' } })).status).toBe(403); });
  it('accepts the desktop app, but never together with a browser cookie', async () => {
    const u = await h.user(), app = { origin: 'http://tauri.localhost' };
    const body = { email: u.email, password: PASSWORD, client: 'native' }, r = await h.call('/auth/login', { body, headers: app });
    expect(r.data.token).toBeTruthy(); expect(r.cookie).toBe('');
    expect((await h.call('/auth/login', { body, headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await h.call('/auth/logout', { method: 'POST', cookie: u.cookie, headers: app })).status).toBe(403);
  });
  it('does not let other origins read answers', async () => { const r = await h.call('/plans', { headers: { origin: 'https://evil.example' } }); expect(r.headers.get('access-control-allow-origin')).not.toBe('https://evil.example'); expect(r.headers.get('access-control-allow-credentials')).toBeNull(); });
});
describe('permissions', () => {
  const ROUTES: [string, string][] = [['/admin/overview', 'system.read'], ['/admin/users', 'users.read'], ['/admin/security', 'security.read'], ['/admin/audit', 'audit.read'], ['/admin/billing', 'billing.read'], ['/admin/analytics', 'analytics.read'], ['/admin/reviews', 'verification.manage'], ['/admin/monitoring', 'monitoring.read'], ['/crm/contacts', 'crm.read'], ['/cms/contents', 'cms.read'], ['/marketing/calendar', 'marketing.read'], ['/ai/proposals', 'ai.admin']];
  it('every staff route follows the role table, for every role', async () => {
    const { ROLE_PERMISSIONS } = await import('@search-it/contracts');
    for (const role of ROLES) { const u = await h.user(role === 'USER' ? ['USER'] : ['USER', role]); for (const [path, p] of ROUTES) { const want = (ROLE_PERMISSIONS[role] as readonly string[]).includes(p) ? 200 : 403; expect([role, path, (await h.call(path, { cookie: u.cookie })).status]).toEqual([role, path, want]); } }
    for (const [path] of ROUTES) expect((await h.call(path)).status).toBe(401);
  });
  it('people cannot touch each other’s records', async () => {
    const a = await h.user(), b = await h.user(); const m = (await h.call('/my/monitors', { cookie: a.cookie, body: { domain: 'mine.example.com', intervalHours: 24 } })).data, t = (await h.call('/my/tickets', { cookie: a.cookie, body: { subject: 'Private', body: 'Text' } })).data, c = (await h.call('/my/domains', { cookie: a.cookie, body: { domain: 'example.net' } })).data;
    expect((await h.call(`/my/monitors/${m.id}`, { method: 'DELETE', cookie: b.cookie })).status).toBe(404); expect((await h.call(`/my/tickets/${t.id}/reply`, { cookie: b.cookie, body: { body: 'x' } })).status).toBe(404); expect((await h.call(`/my/domains/${c.id}`, { method: 'DELETE', cookie: b.cookie })).status).toBe(404); expect(JSON.stringify((await h.call('/my/tickets', { cookie: b.cookie })).data)).not.toContain('Private');
  });
  it('the last administrator cannot be removed', async () => { await h.core.db.user.updateMany({ data: { roles: ['USER'] } }); const a = await h.user(['USER', 'ADMIN']); await a.elevate(); expect((await h.call(`/admin/users/${a.id}/roles`, { method: 'PATCH', cookie: a.cookie, body: { roles: ['USER'] } })).data.code).toBe('LAST_ADMIN'); });
});
describe('personal data', () => {
  it('exports without secrets', async () => { const u = await h.user(['USER'], { mfa: true }), t = JSON.stringify((await h.call('/auth/export', { cookie: u.cookie })).data); expect(t).toContain(u.email); expect(t).not.toMatch(/argon2|mfaSecret|recoveryCodes|passwordHash/); });
  it('deletes the account and its contact', async () => { const u = await h.user(); expect((await h.call('/auth/delete', { cookie: u.cookie, body: { password: PASSWORD, confirm: 'DELETE' } })).status).toBe(201); expect(await h.core.db.user.count({ where: { id: u.id } })).toBe(0); expect(await h.core.db.contact.count({ where: { email: u.email } })).toBe(0); });
});
it('bad input is refused with a clear code', async () => { const r = await h.call('/auth/login', { body: { email: 'not-an-email', password: '' } }); expect(r.status).toBe(400); expect(r.data.code).toBeTruthy(); expect(JSON.stringify(r.data)).not.toMatch(/at .*\.js|prisma/i); expect((await h.call('/auth/login', { raw: '{"email":' })).status).toBe(400); expect(schemas.login).toBeTruthy(); });
