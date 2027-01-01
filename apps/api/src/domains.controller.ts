import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { ENTITLEMENTS, RISK_LEVELS, schemas, type VerificationReport } from '@search-it/contracts';
import { Prisma } from '@search-it/database';
import { normalizeDomain, tryNormalize } from '@search-it/shared';
import { checkOwnership, CLAIM_PREFIX } from '@search-it/domain-intelligence';
import { parseQuery, ruleBasedQuery, type ParsedQuery } from '@search-it/ai';
import { AppError, Core, notFound, type Actor } from './core.js';
import { randomToken, sha256 } from './crypto.js';
import { AiGate } from './ai.controller.js';
import { ApiKeyAllowed, Does, Me, pageOf, planOf, Public, Rate, Who, Zod, type Auth } from './http.js';

type S = typeof schemas; type In<K extends keyof S> = z.infer<S[K]>;
type Q = Record<string, string | undefined>;
const FRESH_MS = 15 * 60_000;

@ApiTags('Domains') @Controller()
export class DomainsController {
  private inflight = new Map<string, Promise<{ id: string; report: VerificationReport }>>();
  constructor(private readonly core: Core, private readonly gate: AiGate) {}

  @Post('verify') @Public() @ApiKeyAllowed() @Does('Check a domain against live sources', schemas.verify)
  async verify(@Body(new Zod(schemas.verify)) b: In<'verify'>, @Me() me: Auth | undefined, @Who() who: Actor) {
    const host = normalizeDomain(b.input).hostname;
    if (!b.fresh) { const c = await this.recent(host); if (c) return { ...c, cached: true }; }
    await this.spend(me, who, 1);
    const r = await this.run(host, me?.user.id ?? null, me?.viaApiKey ? 'API' : 'SEARCH');
    await this.core.metric('verification', me?.viaApiKey ? 'api' : 'web');
    return { ...r, cached: false };
  }
  @Post('verify/bulk') @ApiKeyAllowed() @Rate(30, 3600) @Does('Check up to 50 domains (Business plan)', schemas.bulk)
  async bulk(@Body(new Zod(schemas.bulk)) b: In<'bulk'>, @Me() me: Auth, @Who() who: Actor) {
    const limit = ENTITLEMENTS[await planOf(this.core, me.user.id)].bulkPerRequest;
    if (!limit) throw new AppError(402, 'PLAN_REQUIRED', 'Bulk checks are part of the Business plan.');
    if (b.inputs.length > limit) throw new AppError(400, 'TOO_MANY', `Send up to ${limit} domains at a time.`);
    const hosts = [...new Set(b.inputs.map((i) => tryNormalize(i)?.hostname ?? null).filter((h): h is string => !!h))];
    await this.spend(me, who, hosts.length);
    const out: { input: string; domain?: string; id?: string; risk?: string; reasons?: string[]; error?: string }[] = b.inputs.filter((i) => !tryNormalize(i)).map((input) => ({ input, error: 'Not a valid domain.' }));
    const queue = [...hosts];
    await Promise.all(Array.from({ length: 4 }, async () => { for (let h = queue.shift(); h; h = queue.shift()) { try { const r = (await this.recent(h)) ?? (await this.run(h, me.user.id, 'BULK')); out.push({ input: h, domain: h, id: r.id, risk: r.report.risk, reasons: r.report.riskReasons.slice(0, 3) }); } catch { out.push({ input: h, error: 'The check could not finish.' }); } } }));
    return { results: out };
  }
  @Get('reports/:domain') @Public() @ApiKeyAllowed() @Does('Latest stored report for a domain')
  async report(@Param('domain') raw: string) {
    const host = normalizeDomain(raw).hostname, v = await this.core.db.verification.findFirst({ where: { domain: { name: host } }, orderBy: { completedAt: 'desc' }, include: { domain: { select: { listed: true, listingStatus: true, organization: true, category: true, ownerVerifiedAt: true } } } });
    if (!v) throw new AppError(404, 'NOT_CHECKED', 'This domain has not been checked yet.');
    const d = v.domain;
    return { id: v.id, report: v.report, listing: d.listed && d.listingStatus === 'APPROVED' ? { organization: d.organization, category: d.category, ownerVerifiedAt: d.ownerVerifiedAt } : null };
  }
  @Get('reports/:domain/history') @Public() @Does('Past results for a domain')
  async history(@Param('domain') raw: string, @Me() me?: Auth) {
    const days = ENTITLEMENTS[me ? await planOf(this.core, me.user.id) : 'FREE'].historyDays;
    const rows = await this.core.db.verification.findMany({ where: { domain: { name: normalizeDomain(raw).hostname }, completedAt: { gte: new Date(Date.now() - days * 86_400_000) } }, orderBy: { completedAt: 'desc' }, take: 100, select: { id: true, risk: true, completedAt: true, engineVersion: true } });
    return { days, items: rows };
  }
  @Get('search') @Public() @Does('Search domains that have been checked')
  async search(@Query() q: Q) {
    const risk = (RISK_LEVELS as readonly string[]).includes(q.risk ?? '') ? q.risk! : null;
    const days = Number.parseInt(q.registeredWithinDays ?? '', 10);
    return this.find({ text: (q.q ?? '').slice(0, 200), risk: risk as ParsedQuery['risk'], suffix: q.suffix?.replace(/^\./, '').toLowerCase().slice(0, 30) || null, registeredWithinDays: Number.isFinite(days) && days > 0 ? days : null, listedOnly: q.listed === 'true' }, pageOf(q, 20), q.sort === 'name' ? 'name' : 'recent');
  }
  @Post('search/natural') @Public() @Rate(30, 3600) @Does('Search using everyday language', schemas.nlSearch)
  async natural(@Body(new Zod(schemas.nlSearch)) b: In<'nlSearch'>, @Me() me?: Auth) {
    const direct = tryNormalize(b.query);
    if (direct) return { domain: direct.hostname };
    let parsed = ruleBasedQuery(b.query), mode: 'AI' | 'RULES' = 'RULES';
    if (me && (await this.gate.available())) { try { parsed = (await this.gate.use(me.user.id, 'SEARCH', (p) => parseQuery(p, b.query))).data; mode = 'AI'; } catch { /* the keyword parser still gives an answer */ } }
    return { mode, filters: parsed, ...(await this.find(parsed, pageOf({}, 20), 'recent')) };
  }
  @Get('directory') @Public() @Does('Websites whose ownership was proven through DNS and reviewed by staff')
  async directory(@Query() q: Q) {
    const where: Prisma.DomainWhereInput = { listed: true, listingStatus: 'APPROVED', ownerVerifiedAt: { not: null }, ...(q.category ? { category: q.category } : {}), ...(q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { organization: { contains: q.q, mode: 'insensitive' } }] } : {}) };
    const [total, items, categories] = await Promise.all([this.core.db.domain.count({ where }), this.core.db.domain.findMany({ where, orderBy: { organization: 'asc' }, ...strip(pageOf(q)), select: { name: true, organization: true, category: true, ownerVerifiedAt: true, risk: true, lastCheckedAt: true, title: true } }), this.core.db.domain.groupBy({ by: ['category'], where: { listed: true, listingStatus: 'APPROVED', category: { not: null } }, _count: true })]);
    return { total, items, categories: categories.map((c) => ({ name: c.category, count: c._count })) };
  }
  @Post('abuse-reports') @Rate(20, 3600) @Does('Report a suspicious website for staff review', schemas.report)
  async abuse(@Body(new Zod(schemas.report)) b: In<'report'>, @Me() me: Auth) {
    const d = await this.core.db.domain.findUnique({ where: { name: normalizeDomain(b.domain).hostname } });
    if (!d) throw new AppError(404, 'NOT_CHECKED', 'Check the domain first, then report it.');
    await this.core.db.abuseReport.create({ data: { domainId: d.id, reporterId: me.user.id, reason: b.reason, details: b.details } });
    return { message: 'Thank you. Our team will review this report. It does not change the result until it is confirmed.' };
  }

  /* ---- Signed-in user ---- */
  @Get('my/checks') @Does('My recent checks')
  async mine(@Me() me: Auth, @Query() q: Q) {
    const where = { userId: me.user.id, trigger: { not: 'MONITOR' } }, [total, rows] = await Promise.all([this.core.db.verification.count({ where }), this.core.db.verification.findMany({ where, orderBy: { completedAt: 'desc' }, ...strip(pageOf(q)), select: { id: true, risk: true, trigger: true, completedAt: true, domain: { select: { name: true, title: true } } } })]);
    return { total, items: rows };
  }
  @Get('my/overview') @Does('Dashboard figures')
  async overview(@Me() me: Auth) {
    const u = me.user.id, plan = await planOf(this.core, u), e = ENTITLEMENTS[plan];
    const [usedToday, monitors, alerts, recent, attention] = await Promise.all([this.usedToday(u), this.core.db.monitor.count({ where: { userId: u } }), this.core.db.alert.count({ where: { monitor: { userId: u }, readAt: null } }), this.core.db.verification.findMany({ where: { userId: u, trigger: { not: 'MONITOR' } }, orderBy: { completedAt: 'desc' }, take: 6, select: { id: true, risk: true, completedAt: true, domain: { select: { name: true } } } }), this.core.db.monitor.findMany({ where: { userId: u, domain: { risk: { in: ['HIGH_RISK', 'CAUTION'] } } }, take: 6, include: { domain: { select: { name: true, risk: true, lastCheckedAt: true } } } })]);
    return { plan, usedToday, checksPerDay: e.checksPerDay, monitors, monitorLimit: e.monitors, unreadAlerts: alerts, recent, attention: attention.map((m) => m.domain) };
  }
  @Get('my/monitors') @Does('My monitored domains')
  monitors(@Me() me: Auth) { return this.core.db.monitor.findMany({ where: { userId: me.user.id }, orderBy: { createdAt: 'desc' }, include: { domain: { select: { name: true, risk: true, lastCheckedAt: true } }, _count: { select: { alerts: true } } } }); }
  @Post('my/monitors') @Rate(60, 3600) @Does('Monitor a domain', schemas.monitor)
  async addMonitor(@Body(new Zod(schemas.monitor)) b: In<'monitor'>, @Me() me: Auth, @Who() who: Actor) {
    const n = normalizeDomain(b.domain), max = ENTITLEMENTS[await planOf(this.core, me.user.id)].monitors;
    const domain = await this.ensure(n.hostname);
    const m = await this.core.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'monitor:' + me.user.id}))`;
      if ((await tx.monitor.count({ where: { userId: me.user.id } })) >= max) throw new AppError(402, 'PLAN_LIMIT', `Your plan includes ${max} monitored domains. Remove one or change your plan.`);
      return tx.monitor.create({ data: { userId: me.user.id, domainId: domain.id, intervalHours: b.intervalHours } });
    });
    await this.core.audit(who, 'monitor.created', n.hostname);
    return m;
  }
  @Patch('my/monitors/:id') @Does('Pause or change a monitor', schemas.monitorPatch)
  async patchMonitor(@Param('id') id: string, @Body(new Zod(schemas.monitorPatch)) b: In<'monitorPatch'>, @Me() me: Auth) { const r = await this.core.db.monitor.updateMany({ where: { id, userId: me.user.id }, data: { ...b, ...(b.active ? { nextRunAt: new Date() } : {}) } }); if (!r.count) throw notFound('That monitor'); return { ok: true }; }
  @Delete('my/monitors/:id') @Does('Stop monitoring a domain')
  async deleteMonitor(@Param('id') id: string, @Me() me: Auth) { const r = await this.core.db.monitor.deleteMany({ where: { id, userId: me.user.id } }); if (!r.count) throw notFound('That monitor'); return { ok: true }; }
  @Get('my/alerts') @Does('Changes found on monitored domains')
  async alerts(@Me() me: Auth, @Query() q: Q) { const where = { monitor: { userId: me.user.id } }; const [total, items] = await Promise.all([this.core.db.alert.count({ where }), this.core.db.alert.findMany({ where, orderBy: { createdAt: 'desc' }, ...strip(pageOf(q)), include: { monitor: { select: { domain: { select: { name: true } } } } } })]); return { total, items }; }
  @Post('my/alerts/read') @Does('Mark all alerts as read')
  async readAlerts(@Me() me: Auth) { await this.core.db.alert.updateMany({ where: { monitor: { userId: me.user.id }, readAt: null }, data: { readAt: new Date() } }); return { ok: true }; }
  @Get('my/notifications') @Does('My notifications')
  notifications(@Me() me: Auth) { return this.core.db.notification.findMany({ where: { userId: me.user.id }, orderBy: { createdAt: 'desc' }, take: 50 }); }
  @Post('my/notifications/read') @Does('Mark all notifications as read')
  async readNotifications(@Me() me: Auth) { await this.core.db.notification.updateMany({ where: { userId: me.user.id, readAt: null }, data: { readAt: new Date() } }); return { ok: true }; }

  /* ---- Ownership and directory listing ---- */
  @Get('my/domains') @Does('Domains I have claimed')
  async claims(@Me() me: Auth) { return (await this.core.db.domainClaim.findMany({ where: { userId: me.user.id }, orderBy: { createdAt: 'desc' }, include: { domain: { select: { name: true, listed: true, listingStatus: true, organization: true, category: true, risk: true } } } })).map((c) => ({ ...c, record: { type: 'TXT', host: `_search-it.${c.domain.name}`, value: CLAIM_PREFIX + c.token } })); }
  @Post('my/domains') @Rate(30, 3600) @Does('Start proving that I control a domain', schemas.claim)
  async claim(@Body(new Zod(schemas.claim)) b: In<'claim'>, @Me() me: Auth) {
    const n = normalizeDomain(b.domain);
    if (n.isSubdomain) throw new AppError(400, 'USE_ROOT_DOMAIN', `Claim ${n.registrable} instead. Ownership is proven for the whole domain.`);
    const d = await this.ensure(n.hostname);
    return this.core.db.domainClaim.upsert({ where: { userId_domainId: { userId: me.user.id, domainId: d.id } }, create: { userId: me.user.id, domainId: d.id, token: randomToken(24) }, update: {} });
  }
  @Post('my/domains/:id/check') @Rate(30, 3600) @Does('Look for the ownership record in DNS')
  async checkClaim(@Param('id') id: string, @Me() me: Auth, @Who() who: Actor) {
    const c = await this.core.db.domainClaim.findFirst({ where: { id, userId: me.user.id }, include: { domain: true } }); if (!c) throw notFound('That claim');
    const r = await checkOwnership(c.domain.name, c.token), now = new Date();
    await this.core.db.domainClaim.update({ where: { id }, data: { lastResult: r.detail, ...(r.ok ? { verifiedAt: c.verifiedAt ?? now, lastCheckedAt: now } : {}) } });
    if (r.ok) { await this.core.db.domain.update({ where: { id: c.domainId }, data: { ownerVerifiedAt: now } }); await this.core.audit(who, 'domain.ownership_proven', c.domain.name); }
    return r;
  }
  @Post('my/domains/:id/listing') @Does('Ask to appear in the directory', schemas.listing)
  async listing(@Param('id') id: string, @Body(new Zod(schemas.listing)) b: In<'listing'>, @Me() me: Auth, @Who() who: Actor) {
    const c = await this.core.db.domainClaim.findFirst({ where: { id, userId: me.user.id, verifiedAt: { not: null } }, include: { domain: true } });
    if (!c) throw new AppError(409, 'OWNERSHIP_REQUIRED', 'Prove that you control this domain first.');
    if (b.listed && !b.organization) throw new AppError(400, 'INVALID_INPUT', 'Enter the organisation name to show in the directory.');
    await this.core.db.domain.update({ where: { id: c.domainId }, data: b.listed ? { listed: true, listingStatus: 'PENDING', organization: b.organization!, category: b.category ?? null } : { listed: false, listingStatus: 'NONE' } });
    await this.core.audit(who, b.listed ? 'listing.requested' : 'listing.withdrawn', c.domain.name);
    return { ok: true };
  }
  @Delete('my/domains/:id') @Does('Remove a claim')
  async deleteClaim(@Param('id') id: string, @Me() me: Auth) {
    const c = await this.core.db.domainClaim.findFirst({ where: { id, userId: me.user.id } }); if (!c) throw notFound('That claim');
    await this.core.db.domainClaim.delete({ where: { id } });
    if (!(await this.core.db.domainClaim.count({ where: { domainId: c.domainId, verifiedAt: { not: null } } }))) await this.core.db.domain.update({ where: { id: c.domainId }, data: { ownerVerifiedAt: null, listed: false, listingStatus: 'NONE' } });
    return { ok: true };
  }

  /* ---- API keys ---- */
  @Get('my/api-keys') @Does('My API keys')
  keys(@Me() me: Auth) { return this.core.db.apiKey.findMany({ where: { userId: me.user.id, revokedAt: null }, orderBy: { createdAt: 'desc' }, select: { id: true, name: true, prefix: true, lastUsedAt: true, createdAt: true } }); }
  @Post('my/api-keys') @Rate(20, 3600) @Does('Create an API key. The full key is shown once.', schemas.apiKey)
  async addKey(@Body(new Zod(schemas.apiKey)) b: In<'apiKey'>, @Me() me: Auth, @Who() who: Actor) {
    const max = ENTITLEMENTS[await planOf(this.core, me.user.id)].apiKeys;
    if (!max) throw new AppError(402, 'PLAN_REQUIRED', 'API keys are part of the Business plan.');
    if ((await this.core.db.apiKey.count({ where: { userId: me.user.id, revokedAt: null } })) >= max) throw new AppError(402, 'PLAN_LIMIT', `You can have up to ${max} keys.`);
    const key = 'sik_' + randomToken(32); await this.core.db.apiKey.create({ data: { name: b.name, prefix: key.slice(0, 10), keyHash: sha256(key), userId: me.user.id } }); await this.core.audit(who, 'api_key.created', b.name);
    return { key };
  }
  @Delete('my/api-keys/:id') @Does('Revoke an API key')
  async dropKey(@Param('id') id: string, @Me() me: Auth, @Who() who: Actor) { const r = await this.core.db.apiKey.updateMany({ where: { id, userId: me.user.id, revokedAt: null }, data: { revokedAt: new Date() } }); if (!r.count) throw notFound('That key'); await this.core.audit(who, 'api_key.revoked', id); return { ok: true }; }

  /* ---- Helpers ---- */
  private async recent(host: string) { const v = await this.core.db.verification.findFirst({ where: { domain: { name: host }, completedAt: { gte: new Date(Date.now() - FRESH_MS) } }, orderBy: { completedAt: 'desc' } }); return v ? { id: v.id, report: v.report as unknown as VerificationReport } : null; }
  /** Simultaneous requests for one domain share a single run. */
  private run(host: string, userId: string | null, trigger: 'SEARCH' | 'BULK' | 'API') { const k = `${host}:${userId}`; let p = this.inflight.get(k); if (!p) { p = this.core.verify(this.core.db, host, { userId, trigger }).finally(() => this.inflight.delete(k)); this.inflight.set(k, p); } return p; }
  private async ensure(host: string) { return (await this.core.db.domain.findUnique({ where: { name: host } })) ?? (await this.run(host, null, 'SEARCH'), await this.core.db.domain.findUniqueOrThrow({ where: { name: host } })); }
  private usedToday(userId: string) { return this.core.db.rateBucket.findUnique({ where: { key: `checks:${userId}:${Math.floor(Date.now() / 86_400_000)}` } }).then((r) => r?.count ?? 0); }
  private async spend(me: Auth | undefined, who: Actor, n: number) {
    if (!me) { const r = await this.core.hit(`verify-anon:${who.ip}`, 10, 3600); if (!r.ok) throw new AppError(429, 'SIGN_IN_FOR_MORE', 'You have used the 10 free checks for this hour. Create an account to keep going.'); return; }
    const limit = ENTITLEMENTS[await planOf(this.core, me.user.id)].checksPerDay;
    for (let i = 0; i < n; i++) { const r = await this.core.hit(`checks:${me.user.id}`, limit, 86_400); if (!r.ok) throw new AppError(402, 'PLAN_LIMIT', `Your plan includes ${limit} checks a day. The count resets at midnight UTC.`); }
  }
  private async find(f: Omit<ParsedQuery, 'interpretation'>, page: ReturnType<typeof pageOf>, sort: 'recent' | 'name') {
    const conds: Prisma.Sql[] = [Prisma.sql`TRUE`], text = f.text.trim();
    const doc = Prisma.sql`to_tsvector('simple'::regconfig, replace("name", '.', ' ') || ' ' || "name" || ' ' || coalesce("title", '') || ' ' || coalesce("description", '') || ' ' || coalesce("organization", ''))`;
    if (text) conds.push(Prisma.sql`(${doc} @@ websearch_to_tsquery('simple'::regconfig, ${text}) OR "name" ILIKE ${'%' + text.replace(/[\\%_]/g, '\\$&') + '%'})`);
    if (f.risk) conds.push(Prisma.sql`"risk" = ${f.risk}`);
    if (f.suffix) conds.push(Prisma.sql`("suffix" = ${f.suffix} OR "suffix" LIKE ${'%.' + f.suffix.replace(/[\\%_]/g, '')})`);
    if (f.registeredWithinDays) conds.push(Prisma.sql`"registeredAt" >= ${new Date(Date.now() - Math.min(f.registeredWithinDays, 36_500) * 86_400_000)}`);
    if (f.listedOnly) conds.push(Prisma.sql`"listed" AND "listingStatus" = 'APPROVED'`);
    const where = Prisma.join(conds, ' AND ');
    const [items, count] = await Promise.all([
      this.core.db.$queryRaw<unknown[]>`SELECT "name", "title", "description", "risk", "registrar", "registeredAt", "country", "lastCheckedAt", ("listed" AND "listingStatus" = 'APPROVED') AS "listed", "organization" FROM "Domain" WHERE ${where} ORDER BY ${sort === 'name' ? Prisma.sql`"name" ASC` : Prisma.sql`"lastCheckedAt" DESC`} LIMIT ${page.take} OFFSET ${page.skip}`,
      this.core.db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM "Domain" WHERE ${where}`,
    ]);
    return { total: Number(count[0]!.n), page: page.page, pageSize: page.take, items };
  }
}
export const strip = ({ take, skip }: { take: number; skip: number }) => ({ take, skip });
