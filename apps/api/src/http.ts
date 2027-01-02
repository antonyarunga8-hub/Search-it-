import { applyDecorators, ArgumentsHost, Catch, createParamDecorator, HttpException, Injectable, Logger, SetMetadata, type CanActivate, type ExceptionFilter, type ExecutionContext, type PipeTransform } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiBody, ApiOperation } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { permissionsFor, type Permission, type PlanId, type Role } from '@search-it/contracts';
import { DomainInputError } from '@search-it/shared';
import { AiUnavailableError } from '@search-it/ai';
import { Prisma, type Session, type User } from '@search-it/database';
import { AppError, Core, type Actor } from './core.js';
import { safeEqual, sha256 } from './crypto.js';

export interface Auth { user: User; session: Session | null; permissions: Permission[]; viaApiKey: boolean }
export interface AppRequest extends Request { auth?: Auth; rawBody?: Buffer }

/* ---- Route metadata ---- */
export const Public = () => SetMetadata('public', true);
/** Requires a staff permission. Staff sessions must also have passed two-step verification. */
export const Perm = (...p: Permission[]) => SetMetadata('perm', p);
/** Requires a code from the authenticator app within the last 10 minutes. */
export const Elevated = () => SetMetadata('elevated', true);
export const ApiKeyAllowed = () => SetMetadata('apiKey', true);
export const NoCsrf = () => SetMetadata('noCsrf', true);
export const Rate = (limit: number, seconds: number) => SetMetadata('rate', { limit, seconds });
export const Does = (summary: string, schema?: z.ZodType) => applyDecorators(ApiOperation({ summary }), ...(schema ? [ApiBody({ schema: toOpenApi(schema) })] : []));
function toOpenApi(s: z.ZodType) { const { $schema: _, ...rest } = z.toJSONSchema(s, { target: 'openapi-3.0', io: 'input', unrepresentable: 'any' }) as Record<string, unknown>; return rest as never; }

export const Me = createParamDecorator((_: unknown, c: ExecutionContext) => c.switchToHttp().getRequest<AppRequest>().auth);
export const Who = createParamDecorator((_: unknown, c: ExecutionContext): Actor => { const r = c.switchToHttp().getRequest<AppRequest>(); return { id: r.auth?.user.id ?? null, email: r.auth?.user.email ?? 'anonymous', ip: r.ip ?? null }; });
export class Zod<T extends z.ZodType> implements PipeTransform { constructor(private readonly s: T) {} transform(v: unknown): z.infer<T> { return this.s.parse(v ?? {}) as z.infer<T>; } }

export const COOKIE = 'sit_session';
export function readCookie(req: Request, name: string): string | null { for (const p of (req.headers.cookie ?? '').split(';')) { const i = p.indexOf('='); if (p.slice(0, i).trim() === name) return decodeURIComponent(p.slice(i + 1).trim()); } return null; }

export async function planOf(core: Core, userId: string): Promise<PlanId> {
  const s = await core.db.subscription.findUnique({ where: { userId } });
  return s && ['ACTIVE', 'PAST_DUE'].includes(s.status) ? (s.planId as PlanId) : 'FREE';
}

@Injectable()
export class AppGuard implements CanActivate {
  private local = new Map<string, { n: number; until: number }>();
  constructor(private readonly core: Core, private readonly reflector: Reflector) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AppRequest>(), res = ctx.switchToHttp().getResponse<Response>();
    const meta = <T>(k: string) => this.reflector.getAllAndOverride<T>(k, [ctx.getHandler(), ctx.getClass()]);
    this.flood(req.ip ?? 'unknown');

    const header = req.headers.authorization, bearer = header?.startsWith('Bearer ') ? header.slice(7) : null;
    const cookie = bearer ? null : readCookie(req, COOKIE);
    // The desktop and mobile apps have their own origins. They never use the cookie, so a listed origin is fine without one.
    // Custom headers cannot be sent cross-origin without a CORS preflight, which only trusted origins pass.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !bearer && !meta('noCsrf')) {
      const origin = req.headers.origin;
      if (!req.headers['x-search-it-client'] || (origin && origin !== this.core.appUrl && (cookie || !this.core.appOrigins.includes(origin)))) { await this.core.security('CSRF_BLOCKED', 'MEDIUM', `Blocked a cross-site ${req.method} request.`, { ip: req.ip }); throw new AppError(403, 'CSRF', 'This request did not come from the Search-it app.'); }
    }
    const token = bearer ?? cookie;
    if (token) req.auth = (token.startsWith('sik_') ? await this.apiKey(token, !!meta('apiKey')) : await this.session(token)) ?? undefined;

    const rate = meta<{ limit: number; seconds: number }>('rate');
    if (rate) {
      const r = await this.core.hit(`${ctx.getClass().name}.${ctx.getHandler().name}:${req.auth?.user.id ?? req.ip}`, rate.limit, rate.seconds);
      if (!r.ok) { res.setHeader('retry-after', r.retryAfter); if (r.count === rate.limit + 1) await this.core.security('RATE_LIMITED', 'LOW', `Rate limit reached on ${req.method} ${req.route?.path ?? ''}.`, { ip: req.ip, userId: req.auth?.user.id }); throw new AppError(429, 'RATE_LIMITED', `Too many attempts. Try again in ${r.retryAfter < 120 ? r.retryAfter + ' seconds' : Math.ceil(r.retryAfter / 60) + ' minutes'}.`); }
    }
    if (meta('public')) return true;
    if (!req.auth) throw new AppError(401, 'SIGN_IN_REQUIRED', 'Sign in to continue.');
    const perms = meta<Permission[]>('perm');
    if (perms) {
      if (!perms.every((p) => req.auth!.permissions.includes(p))) { await this.core.security('ACCESS_DENIED', 'MEDIUM', `Denied ${req.method} ${req.route?.path ?? ''}.`, { ip: req.ip, userId: req.auth.user.id }); throw new AppError(403, 'FORBIDDEN', 'Your role does not allow this.'); }
      if (!req.auth.session?.mfaAt) throw new AppError(403, 'MFA_REQUIRED', 'Turn on two-step verification in Settings to use staff tools.');
    }
    if (meta('elevated') && !(req.auth.session?.elevatedAt && Date.now() - req.auth.session.elevatedAt.getTime() < 10 * 60_000)) throw new AppError(403, 'CONFIRMATION_REQUIRED', 'Enter a code from your authenticator app to confirm this action.');
    return true;
  }
  private flood(ip: string) {
    const now = Date.now(), b = this.local.get(ip);
    if (this.local.size > 50_000) this.local.clear();
    if (!b || b.until < now) { this.local.set(ip, { n: 1, until: now + 60_000 }); return; }
    if (++b.n > Number(process.env.REQUESTS_PER_MINUTE ?? 600)) throw new AppError(429, 'RATE_LIMITED', 'Too many requests. Wait a minute and try again.');
  }
  private async session(token: string): Promise<Auth | null> {
    const s = await this.core.db.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
    if (!s || s.expiresAt < new Date() || s.user.disabledAt) return null;
    const { user, ...session } = s;
    if (Date.now() - session.lastSeenAt.getTime() > 5 * 60_000) await this.core.db.session.updateMany({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
    return { user, session, permissions: permissionsFor(user.roles as Role[]), viaApiKey: false };
  }
  private async apiKey(token: string, allowed: boolean): Promise<Auth | null> {
    if (!allowed) throw new AppError(403, 'API_KEY_NOT_ALLOWED', 'API keys cannot be used for this address.');
    const k = await this.core.db.apiKey.findUnique({ where: { keyHash: sha256(token) }, include: { user: true } });
    if (!k || k.revokedAt || k.user.disabledAt || (await planOf(this.core, k.userId)) !== 'BUSINESS') throw new AppError(401, 'API_KEY_INVALID', 'This API key is wrong, revoked, or belongs to an account without the Business plan.');
    await this.core.db.apiKey.update({ where: { id: k.id }, data: { lastUsedAt: new Date() } });
    return { user: k.user, session: null, permissions: [], viaApiKey: true };
  }
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly log = new Logger('API');
  catch(e: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>(), req = host.switchToHttp().getRequest<Request>();
    if (res.headersSent) return;
    let status = 500, code = 'INTERNAL', message = 'Something went wrong on our side. Try again.', details: unknown;
    if (e instanceof z.ZodError) { status = 400; code = 'INVALID_INPUT'; details = e.issues.map((i) => ({ field: i.path.join('.'), message: i.message })); message = e.issues[0] ? `${i18nField(e.issues[0].path)}${e.issues[0].message}` : 'Check the form and try again.'; }
    else if (e instanceof DomainInputError) { status = 400; code = 'INVALID_DOMAIN'; message = e.message; }
    else if (e instanceof AiUnavailableError) { status = 503; code = e.code; message = e.message; }
    else if (e instanceof HttpException) { status = e.getStatus(); const b = e.getResponse() as any; code = b?.code ?? (status === 413 ? 'TOO_LARGE' : 'HTTP_' + status); message = b?.code ? b.message : status === 404 ? 'That address does not exist.' : typeof b?.message === 'string' ? b.message : e.message; details = b?.details; }
    else if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') { status = 409; code = 'ALREADY_EXISTS'; message = 'An item with those details already exists.'; }
    else if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === 'P2025' || e.code === 'P2003')) { status = 404; code = 'NOT_FOUND'; message = 'That item was not found.'; }
    else if ((e as any)?.type === 'entity.too.large') { status = 413; code = 'TOO_LARGE'; message = 'That request is too large.'; }
    else if ((e as any)?.type === 'entity.parse.failed') { status = 400; code = 'INVALID_JSON'; message = 'The request body is not valid JSON.'; }
    if (status >= 500 && status !== 503) this.log.error(`${req.method} ${req.path}: ${(e as Error)?.stack ?? e}`);
    res.status(status).json({ statusCode: status, code, message, ...(details ? { details } : {}) });
  }
}
const i18nField = (p: PropertyKey[]) => (p.length ? `${String(p[p.length - 1]).replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}: ` : '');
export { safeEqual };
export const pageOf = (q: Record<string, string | undefined>, size = 25) => { const page = Math.min(10_000, Math.max(1, Number.parseInt(q.page ?? '1', 10) || 1)); return { page, take: size, skip: (page - 1) * size }; };
