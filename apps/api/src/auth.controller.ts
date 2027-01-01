import { Body, Controller, Delete, Get, Param, Patch, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { hash, verify as verifyHash } from '@node-rs/argon2';
import type { Response } from 'express';
import type { z } from 'zod';
import { ENTITLEMENTS, permissionsFor, schemas, type Role } from '@search-it/contracts';
import type { User } from '@search-it/database';
import { mailConfigured, sendMail } from '@search-it/workers';
import { AppError, Core, type Actor } from './core.js';
import { decrypt, encrypt, newTotpSecret, randomToken, sha256, verifyTotp } from './crypto.js';
import { COOKIE, Does, Me, planOf, Public, Rate, Who, Zod, type AppRequest, type Auth } from './http.js';

type S = typeof schemas; type In<K extends keyof S> = z.infer<S[K]>;
/** OWASP-recommended Argon2id parameters. */
export const hashPassword = (p: string) => hash(p, { memoryCost: 19_456, timeCost: 2, parallelism: 1 });
const DECOY = hashPassword(randomToken());
const HOURS = 3_600_000;

@ApiTags('Account') @Controller('auth')
export class AuthController {
  constructor(private readonly core: Core) {}

  @Post('register') @Public() @Rate(5, 3600) @Does('Create an account', schemas.register)
  async register(@Body(new Zod(schemas.register)) b: In<'register'>, @Who() who: Actor) {
    if (!(await this.core.settings()).registrationOpen) throw new AppError(403, 'REGISTRATION_CLOSED', 'New accounts are closed at the moment.');
    weak(b.password, b.email, b.name);
    if (await this.core.db.user.findUnique({ where: { email: b.email } })) throw new AppError(409, 'ACCOUNT_EXISTS', 'An account already uses that email. Sign in instead.');
    const user = await this.core.db.user.create({ data: { email: b.email, name: b.name, passwordHash: await hashPassword(b.password), marketingConsent: b.marketingConsent, consentAt: b.marketingConsent ? new Date() : null } });
    // Every CRM record comes from a real interaction. Signing up is one.
    const contact = await this.core.db.contact.upsert({ where: { email: b.email }, create: { email: b.email, name: b.name, source: 'SIGNUP', lawfulBasis: 'Contract: the person created an account', marketingConsent: b.marketingConsent, userId: user.id }, update: { userId: user.id, ...(b.marketingConsent ? { marketingConsent: true } : {}) } });
    await this.core.db.activity.create({ data: { contactId: contact.id, kind: 'SYSTEM', body: 'Created a Search-it account.' } });
    await this.core.metric('signup');
    await this.core.audit({ ...who, id: user.id, email: user.email }, 'account.created', user.id);
    return { ok: true, verificationEmailSent: await this.mailToken(user, 'VERIFY_EMAIL') };
  }

  @Post('login') @Public() @Rate(20, 900) @Does('Sign in. Native clients receive a token; browsers receive a cookie.', schemas.login)
  async login(@Body(new Zod(schemas.login)) b: In<'login'>, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    const user = await this.core.db.user.findUnique({ where: { email: b.email } }), ip = req.ip ?? null;
    const bad = new AppError(401, 'BAD_CREDENTIALS', 'The email or password is not correct.');
    // Hash even when the account is unknown or locked so response time reveals nothing.
    const good = await verifyHash(user?.passwordHash ?? (await DECOY), b.password);
    if (!user) throw bad;
    if (user.lockedUntil && user.lockedUntil > new Date()) { await this.core.security('LOGIN_WHILE_LOCKED', 'MEDIUM', 'Sign-in attempted on a locked account.', { ip, userId: user.id }); throw new AppError(429, 'ACCOUNT_LOCKED', 'Too many failed attempts. Wait 15 minutes and try again.'); }
    if (!good) { await this.failed(user, ip); throw bad; }
    if (user.disabledAt) throw new AppError(403, 'ACCOUNT_DISABLED', 'This account has been disabled. Contact support.');
    let mfaAt: Date | null = null;
    if (user.mfaEnabledAt) {
      if (!b.code) return { mfaRequired: true };
      if (!(await this.checkCode(user, b.code))) { await this.failed(user, ip); throw new AppError(401, 'BAD_CODE', 'That code is not correct or was already used.'); }
      mfaAt = new Date();
    }
    await this.core.db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
    const token = randomToken(), staff = permissionsFor(user.roles as Role[]).length > 0;
    const expiresAt = new Date(Date.now() + (staff ? 12 * HOURS : 30 * 24 * HOURS));
    await this.core.db.session.create({ data: { tokenHash: sha256(token), userId: user.id, client: b.client, ip, userAgent: req.headers['user-agent']?.slice(0, 300) ?? null, mfaAt, expiresAt } });
    await this.core.audit({ id: user.id, email: user.email, ip }, 'session.created', null, { client: b.client, mfa: !!mfaAt });
    if (b.client === 'native') return { token, expiresAt };
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: this.core.appUrl.startsWith('https:'), path: '/', expires: expiresAt });
    return { ok: true };
  }

  @Post('logout') @Does('Sign out of this session')
  async logout(@Me() me: Auth, @Res({ passthrough: true }) res: Response) { if (me.session) await this.core.db.session.deleteMany({ where: { id: me.session.id } }); res.clearCookie(COOKIE, { path: '/' }); return { ok: true }; }

  @Get('status') @Public() @Does('Whether this browser is signed in')
  status(@Me() me?: Auth) { return { signedIn: !!me }; }
  @Get('me') @Does('The signed-in account, its plan and permissions')
  async me(@Me() me: Auth) {
    const plan = await planOf(this.core, me.user.id), { id, email, name, roles, emailVerifiedAt, mfaEnabledAt, marketingConsent, emailAlerts, createdAt } = me.user;
    return { id, email, name, roles, emailVerified: !!emailVerifiedAt, emailDelivery: mailConfigured(), mfaEnabled: !!mfaEnabledAt, mfaSession: !!me.session?.mfaAt, marketingConsent, emailAlerts, createdAt, permissions: me.permissions, plan, entitlements: ENTITLEMENTS[plan], unread: await this.core.db.notification.count({ where: { userId: id, readAt: null } }) };
  }
  @Patch('me') @Does('Update profile and preferences', schemas.profile)
  async update(@Me() me: Auth, @Body(new Zod(schemas.profile)) b: In<'profile'>) {
    await this.core.db.user.update({ where: { id: me.user.id }, data: { ...b, ...(b.marketingConsent !== undefined ? { consentAt: new Date() } : {}) } });
    if (b.marketingConsent !== undefined) await this.core.db.contact.updateMany({ where: { userId: me.user.id }, data: { marketingConsent: b.marketingConsent } });
    return { ok: true };
  }
  @Post('password') @Rate(10, 3600) @Does('Change password and sign out other sessions', schemas.changePassword)
  async password(@Me() me: Auth, @Who() who: Actor, @Body(new Zod(schemas.changePassword)) b: In<'changePassword'>) {
    if (!(await verifyHash(me.user.passwordHash, b.current))) throw new AppError(400, 'BAD_PASSWORD', 'Your current password is not correct.');
    weak(b.next, me.user.email, me.user.name);
    await this.core.db.user.update({ where: { id: me.user.id }, data: { passwordHash: await hashPassword(b.next) } });
    await this.core.db.session.deleteMany({ where: { userId: me.user.id, NOT: { id: me.session?.id ?? '' } } });
    await this.core.audit(who, 'account.password_changed', me.user.id);
    return { ok: true };
  }
  @Post('forgot') @Public() @Rate(5, 3600) @Does('Request a password reset email', schemas.forgot)
  async forgot(@Body(new Zod(schemas.forgot)) b: In<'forgot'>) {
    if (!mailConfigured()) throw new AppError(503, 'EMAIL_NOT_CONFIGURED', 'Password reset by email is not available because email delivery has not been set up. Contact the site administrator.');
    const u = await this.core.db.user.findUnique({ where: { email: b.email } });
    if (u && !u.disabledAt) void this.mailToken(u, 'RESET_PASSWORD').catch(() => undefined);
    return { message: 'If an account uses that address, a reset link is on its way.' };
  }
  @Post('reset') @Public() @Rate(10, 3600) @Does('Set a new password with a reset token', schemas.reset)
  async reset(@Body(new Zod(schemas.reset)) b: In<'reset'>, @Who() who: Actor) {
    weak(b.password);
    const t = await this.useToken(b.token, 'RESET_PASSWORD');
    await this.core.db.$transaction([this.core.db.user.update({ where: { id: t.userId }, data: { passwordHash: await hashPassword(b.password), failedLogins: 0, lockedUntil: null } }), this.core.db.session.deleteMany({ where: { userId: t.userId } })]);
    await this.core.audit({ ...who, id: t.userId }, 'account.password_reset', t.userId);
    return { ok: true };
  }
  @Post('verify-email') @Public() @Rate(20, 3600) @Does('Confirm an email address', schemas.token)
  async verifyEmail(@Body(new Zod(schemas.token)) b: In<'token'>) { const t = await this.useToken(b.token, 'VERIFY_EMAIL'); await this.core.db.user.update({ where: { id: t.userId }, data: { emailVerifiedAt: new Date() } }); return { ok: true }; }
  @Post('resend-verification') @Rate(3, 3600) @Does('Send the confirmation email again')
  async resend(@Me() me: Auth) { if (!(await this.mailToken(me.user, 'VERIFY_EMAIL'))) throw new AppError(503, 'EMAIL_NOT_CONFIGURED', 'Email delivery has not been set up, so the message could not be sent.'); return { ok: true }; }

  /* ---- Two-step verification ---- */
  @Post('mfa/setup') @Rate(10, 3600) @Does('Start two-step verification setup')
  async mfaSetup(@Me() me: Auth) {
    if (me.user.mfaEnabledAt) throw new AppError(409, 'MFA_ALREADY_ON', 'Two-step verification is already on.');
    const secret = newTotpSecret();
    await this.core.db.user.update({ where: { id: me.user.id }, data: { mfaSecret: encrypt(secret, this.core.key), mfaLastStep: 0 } });
    return { secret, uri: `otpauth://totp/${encodeURIComponent('Search-it:' + me.user.email)}?secret=${secret}&issuer=Search-it` };
  }
  @Post('mfa/enable') @Rate(10, 900) @Does('Finish setup with a code and receive recovery codes', schemas.code)
  async mfaEnable(@Me() me: Auth, @Who() who: Actor, @Body(new Zod(schemas.code)) b: In<'code'>) {
    if (me.user.mfaEnabledAt || !me.user.mfaSecret) throw new AppError(409, 'MFA_NOT_STARTED', 'Start setup again.');
    const step = verifyTotp(decrypt(me.user.mfaSecret, this.core.key), b.code, me.user.mfaLastStep);
    if (step === null) throw new AppError(400, 'BAD_CODE', 'That code is not correct. Check that your phone’s clock is set automatically.');
    const recoveryCodes = Array.from({ length: 10 }, () => randomToken(8).replace(/[-_]/g, 'x').slice(0, 10).toUpperCase());
    await this.core.db.user.update({ where: { id: me.user.id }, data: { mfaEnabledAt: new Date(), mfaLastStep: step, recoveryCodes: recoveryCodes.map(sha256) } });
    await this.core.db.session.deleteMany({ where: { userId: me.user.id, NOT: { id: me.session!.id } } });
    await this.core.db.session.update({ where: { id: me.session!.id }, data: { mfaAt: new Date() } });
    await this.core.audit(who, 'mfa.enabled', me.user.id);
    return { recoveryCodes };
  }
  @Post('mfa/disable') @Rate(5, 900) @Does('Turn off two-step verification', schemas.mfaDisable)
  async mfaDisable(@Me() me: Auth, @Who() who: Actor, @Body(new Zod(schemas.mfaDisable)) b: In<'mfaDisable'>) {
    if (me.permissions.length) throw new AppError(403, 'MFA_MANDATORY', 'Staff accounts must keep two-step verification on.');
    if (!(await verifyHash(me.user.passwordHash, b.password)) || !(await this.checkCode(me.user, b.code))) throw new AppError(400, 'BAD_CREDENTIALS', 'The password or code is not correct.');
    await this.core.db.user.update({ where: { id: me.user.id }, data: { mfaEnabledAt: null, mfaSecret: null, recoveryCodes: [] } });
    await this.core.audit(who, 'mfa.disabled', me.user.id); await this.core.security('MFA_DISABLED', 'MEDIUM', 'Two-step verification was turned off.', { userId: me.user.id, ip: who.ip });
    return { ok: true };
  }
  @Post('elevate') @Rate(10, 900) @Does('Confirm identity before a sensitive action', schemas.code)
  async elevate(@Me() me: Auth, @Who() who: Actor, @Body(new Zod(schemas.code)) b: In<'code'>) {
    if (!me.user.mfaEnabledAt || !me.session) throw new AppError(403, 'MFA_REQUIRED', 'Turn on two-step verification first.');
    if (!(await this.checkCode(me.user, b.code))) { await this.core.security('ELEVATION_FAILED', 'MEDIUM', 'A confirmation code was rejected.', { userId: me.user.id, ip: who.ip }); throw new AppError(400, 'BAD_CODE', 'That code is not correct or was already used.'); }
    await this.core.db.session.update({ where: { id: me.session.id }, data: { elevatedAt: new Date() } }); await this.core.audit(who, 'session.elevated');
    return { ok: true, minutes: 10 };
  }

  @Get('sessions') @Does('List signed-in devices')
  async sessions(@Me() me: Auth) { return (await this.core.db.session.findMany({ where: { userId: me.user.id, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: 'desc' }, select: { id: true, client: true, ip: true, userAgent: true, createdAt: true, lastSeenAt: true } })).map((s) => ({ ...s, current: s.id === me.session?.id })); }
  @Delete('sessions/:id') @Does('Sign out a device')
  async revoke(@Me() me: Auth, @Param('id') id: string) { await this.core.db.session.deleteMany({ where: { id, userId: me.user.id } }); return { ok: true }; }

  @Get('export') @Rate(5, 3600) @Does('Download all personal data held about this account')
  async exportMe(@Me() me: Auth) {
    const w = { where: { userId: me.user.id } }, db = this.core.db;
    const { passwordHash: _p, mfaSecret: _m, recoveryCodes: _r, mfaLastStep: _l, ...account } = me.user;
    return { exportedAt: new Date(), account, contact: await db.contact.findUnique({ where: { userId: me.user.id }, include: { activities: true } }), verifications: await db.verification.findMany({ ...w, select: { id: true, trigger: true, risk: true, completedAt: true, domain: { select: { name: true } } } }), monitors: await db.monitor.findMany({ ...w, include: { domain: { select: { name: true } } } }), tickets: await db.ticket.findMany({ ...w, include: { messages: { where: { internal: false } } } }), invoices: await db.invoice.findMany({ ...w, include: { payments: true } }), notifications: await db.notification.findMany(w) };
  }
  @Post('delete') @Rate(5, 3600) @Does('Delete this account', schemas.deleteAccount)
  async deleteMe(@Me() me: Auth, @Who() who: Actor, @Body(new Zod(schemas.deleteAccount)) b: In<'deleteAccount'>, @Res({ passthrough: true }) res: Response) {
    if (!(await verifyHash(me.user.passwordHash, b.password))) throw new AppError(400, 'BAD_PASSWORD', 'That password is not correct.');
    if (me.user.roles.includes('ADMIN') && (await this.core.db.user.count({ where: { roles: { has: 'ADMIN' }, disabledAt: null } })) <= 1) throw new AppError(409, 'LAST_ADMIN', 'You are the only administrator. Give someone else that role first.');
    await this.core.db.contact.deleteMany({ where: { userId: me.user.id } });
    if (await this.core.db.invoice.count({ where: { userId: me.user.id } })) {
      // Financial records must be kept, so personal details are erased and the row is retained.
      await this.core.db.$transaction([this.core.db.session.deleteMany({ where: { userId: me.user.id } }), this.core.db.apiKey.deleteMany({ where: { userId: me.user.id } }), this.core.db.monitor.deleteMany({ where: { userId: me.user.id } }), this.core.db.notification.deleteMany({ where: { userId: me.user.id } }),
        this.core.db.user.update({ where: { id: me.user.id }, data: { email: `deleted-${me.user.id}@invalid`, name: 'Deleted account', passwordHash: await hashPassword(randomToken()), disabledAt: new Date(), mfaSecret: null, mfaEnabledAt: null, recoveryCodes: [], marketingConsent: false } })]);
    } else await this.core.db.user.delete({ where: { id: me.user.id } });
    await this.core.audit({ ...who, email: 'deleted account' }, 'account.deleted', me.user.id); res.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  }

  private async failed(u: User, ip: string | null) {
    const n = u.failedLogins + 1, lock = n >= 8;
    await this.core.db.user.update({ where: { id: u.id }, data: { failedLogins: lock ? 0 : { increment: 1 }, lockedUntil: lock ? new Date(Date.now() + 15 * 60_000) : null } });
    await this.core.security(lock ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED', lock ? 'HIGH' : 'LOW', lock ? 'An account was locked after repeated failed sign-ins.' : 'A sign-in attempt failed.', { ip, userId: u.id });
  }
  private async checkCode(u: User, raw: string): Promise<boolean> {
    if (!u.mfaSecret) return false;
    const code = raw.replace(/\s/g, ''), step = verifyTotp(decrypt(u.mfaSecret, this.core.key), code, u.mfaLastStep);
    if (step !== null) return (await this.core.db.user.updateMany({ where: { id: u.id, mfaLastStep: { lt: step } }, data: { mfaLastStep: step } })).count === 1;
    const h = sha256(code.toUpperCase());
    if (!u.recoveryCodes.includes(h)) return false;
    return (await this.core.db.user.updateMany({ where: { id: u.id, recoveryCodes: { has: h } }, data: { recoveryCodes: u.recoveryCodes.filter((c) => c !== h) } })).count === 1;
  }
  private async mailToken(u: User, kind: 'VERIFY_EMAIL' | 'RESET_PASSWORD'): Promise<boolean> {
    if (!mailConfigured()) return false;
    const token = randomToken(), reset = kind === 'RESET_PASSWORD';
    await this.core.db.authToken.create({ data: { kind, userId: u.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + (reset ? 1 : 48) * HOURS) } });
    const url = `${this.core.appUrl}/${reset ? 'reset' : 'verify-email'}#token=${token}`;
    return sendMail(u.email, reset ? 'Reset your Search-it password' : 'Confirm your email for Search-it', `Hello ${u.name},\n\n${reset ? 'Use this link within one hour to set a new password' : 'Use this link to confirm your email address'}:\n${url}\n\nIf you did not ask for this, you can ignore this message.`).catch(() => false);
  }
  private async useToken(token: string, kind: string) {
    const t = await this.core.db.authToken.findUnique({ where: { tokenHash: sha256(token) } });
    const used = t && t.kind === kind ? await this.core.db.authToken.updateMany({ where: { id: t.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } }) : { count: 0 };
    if (!t || !used.count) throw new AppError(400, 'BAD_TOKEN', 'This link has expired or was already used.');
    return t;
  }
}
const COMMON = ['password', '123456', 'qwerty', 'letmein', 'welcome', 'iloveyou', 'searchit', 'search-it', 'admin'];
export function weak(p: string, ...personal: string[]) {
  const s = p.toLowerCase();
  const stripped = COMMON.reduce((a, c) => a.replaceAll(c, ''), s);
  if (new Set(s).size < 5 || stripped.length < 6 || personal.some((x) => x.length > 3 && s.replaceAll(x.toLowerCase(), '').length < 6)) throw new AppError(400, 'WEAK_PASSWORD', 'That password is too easy to guess. Try several unrelated words.');
}
