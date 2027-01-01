import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { CALENDAR_CHANNELS, CAMPAIGN_STATUSES, schemas } from '@search-it/contracts';
import { mailConfigured, sendMail } from '@search-it/workers';
import { AppError, Core, notFound, type Actor } from './core.js';
import { segmentWhere } from './crm.controller.js';
import { Does, Elevated, Me, Perm, Public, Rate, Who, Zod, type Auth } from './http.js';

type S = typeof schemas; type In<K extends keyof S> = z.infer<S[K]>; type Q = Record<string, string | undefined>;
type Status = (typeof CAMPAIGN_STATUSES)[number];
const NEXT: Record<Status, Status[]> = { DRAFT: ['IN_REVIEW', 'CANCELLED'], IN_REVIEW: ['DRAFT', 'APPROVED', 'CANCELLED'], APPROVED: ['ACTIVE', 'DRAFT', 'CANCELLED'], ACTIVE: ['COMPLETED', 'CANCELLED'], COMPLETED: [], CANCELLED: ['DRAFT'] };

@ApiTags('Marketing') @Controller('marketing')
export class MarketingController {
  constructor(private readonly core: Core) {}
  @Get('calendar') @Perm('marketing.read') @Does('Marketing calendar')
  calendar(@Query() q: Q) { const d = (v?: string) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v) : undefined), from = d(q.from), to = d(q.to); return this.core.db.calendarEntry.findMany({ where: { ...(from || to ? { date: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}), ...(q.channel && (CALENDAR_CHANNELS as readonly string[]).includes(q.channel) ? { channel: q.channel } : {}) }, orderBy: [{ date: 'asc' }, { channel: 'asc' }], include: { campaign: { select: { id: true, name: true } } } }); }
  @Post('calendar') @Perm('marketing.write') @Does('Add a calendar entry', schemas.calendarEntry)
  addEntry(@Body(new Zod(schemas.calendarEntry)) b: In<'calendarEntry'>) { return this.core.db.calendarEntry.create({ data: { ...b, date: new Date(b.date), keyword: b.keyword ?? null, sourceUrl: b.sourceUrl ?? null, campaignId: b.campaignId ?? null } }); }
  @Patch('calendar/:id') @Perm('marketing.write') @Does('Edit an entry. Approval needs the approver permission.', schemas.calendarPatch)
  async patchEntry(@Param('id') id: string, @Body(new Zod(schemas.calendarPatch)) b: In<'calendarPatch'>, @Me() me: Auth, @Who() who: Actor) {
    const e = await this.core.db.calendarEntry.findUnique({ where: { id } }); if (!e) throw notFound('That entry');
    if (b.status === 'APPROVED' && !me.permissions.includes('marketing.approve')) throw new AppError(403, 'FORBIDDEN', 'Only an approver can approve marketing content.');
    if (b.status === 'PUBLISHED' && !e.approvedBy) throw new AppError(409, 'APPROVAL_REQUIRED', 'This entry must be approved before it is published.');
    if (b.status === 'PUBLISHED' && !b.publishedUrl && e.channel !== 'EMAIL' && e.channel !== 'IN_APP') throw new AppError(400, 'INVALID_INPUT', 'Add the address of the published post.');
    const changed = (b.title && b.title !== e.title) || (b.brief && b.brief !== e.brief);
    const r = await this.core.db.calendarEntry.update({ where: { id }, data: { ...b, ...(b.date ? { date: new Date(b.date) } : {}), ...(b.status === 'APPROVED' ? { approvedBy: me.user.id } : changed ? { approvedBy: null, status: b.status ?? 'DRAFTED' } : {}) } }); if (b.status) await this.core.audit(who, `calendar.${b.status.toLowerCase()}`, id); return r;
  }
  @Delete('calendar/:id') @Perm('marketing.write') @Does('Delete an entry') async dropEntry(@Param('id') id: string) { await this.core.db.calendarEntry.delete({ where: { id } }); return { ok: true }; }

  @Get('campaigns') @Perm('marketing.read') @Does('Campaigns') campaigns() { return this.core.db.campaign.findMany({ orderBy: { startsAt: 'asc' }, include: { segment: { select: { name: true } }, _count: { select: { entries: true } } } }).then((l) => l.map((c) => ({ ...c, allowedTransitions: NEXT[c.status as Status] }))); }
  @Post('campaigns') @Perm('marketing.write') @Does('Create a campaign', schemas.campaign)
  async addCampaign(@Body(new Zod(schemas.campaign)) b: In<'campaign'>, @Who() who: Actor) { if (b.endsAt <= b.startsAt) throw new AppError(400, 'INVALID_INPUT', 'The end must be after the start.'); const c = await this.core.db.campaign.create({ data: { ...b, startsAt: new Date(b.startsAt), endsAt: new Date(b.endsAt), segmentId: b.segmentId ?? null } }); await this.core.audit(who, 'campaign.created', c.id); return c; }
  @Post('campaigns/:id/transition') @Perm('marketing.write') @Does('Move a campaign through approval', schemas.campaignTransition)
  async move(@Param('id') id: string, @Body(new Zod(schemas.campaignTransition)) b: In<'campaignTransition'>, @Me() me: Auth, @Who() who: Actor) { const c = await this.core.db.campaign.findUnique({ where: { id } }); if (!c) throw notFound('That campaign'); if (!NEXT[c.status as Status].includes(b.to)) throw new AppError(409, 'INVALID_TRANSITION', `A campaign cannot move from ${c.status} to ${b.to}.`); if (['APPROVED', 'ACTIVE'].includes(b.to) && !me.permissions.includes('marketing.approve')) throw new AppError(403, 'FORBIDDEN', 'Only an approver can approve or start a campaign.'); const r = await this.core.db.campaign.update({ where: { id }, data: { status: b.to, ...(b.to === 'APPROVED' ? { approvedBy: me.user.id, approvedAt: new Date() } : b.to === 'DRAFT' ? { approvedBy: null, approvedAt: null } : {}) } }); await this.core.audit(who, `campaign.${b.to.toLowerCase()}`, id, { budgetMinor: c.budgetMinor, note: b.note }); return r; }
  /** Email goes only to people who opted in, only for approved campaigns, and only after a fresh confirmation code. */
  @Post('campaigns/:id/send-email') @Perm('marketing.approve') @Elevated() @Rate(5, 3600) @Does('Send an approved email entry to opted-in contacts')
  async send(@Param('id') id: string, @Body('entryId') entryId: unknown, @Who() who: Actor) {
    if (!mailConfigured()) throw new AppError(503, 'EMAIL_NOT_CONFIGURED', 'Email delivery has not been set up.');
    const c = await this.core.db.campaign.findUnique({ where: { id }, include: { segment: true } }), e = await this.core.db.calendarEntry.findFirst({ where: { id: String(entryId ?? ''), campaignId: id, channel: 'EMAIL' } }); if (!c || !e) throw notFound('That email');
    if (c.status !== 'ACTIVE' || e.status !== 'APPROVED') throw new AppError(409, 'APPROVAL_REQUIRED', 'The campaign must be active and the email approved.');
    const claimed = await this.core.db.calendarEntry.updateMany({ where: { id: e.id, status: 'APPROVED' }, data: { status: 'PUBLISHED' } }); if (!claimed.count) throw new AppError(409, 'ALREADY_SENT', 'This email was already sent.');
    const people = await this.core.db.contact.findMany({ where: { AND: [segmentWhere((c.segment?.rule ?? {}) as never), { marketingConsent: true }] }, select: { id: true, email: true }, take: 5000 }); let sent = 0, failed = 0;
    for (const p of people) { try { await sendMail(p.email, e.title, `${e.brief}\n\nYou receive this because you opted in. Turn it off at any time in Settings: ${this.core.appUrl}/app/settings`); await this.core.db.activity.create({ data: { contactId: p.id, kind: 'EMAIL_SENT', body: e.title } }); sent++; } catch { failed++; } }
    await this.core.audit(who, 'campaign.email_sent', id, { entry: e.id, sent, failed }); return { sent, failed };
  }
  @Get('research') @Perm('marketing.read') @Does('Competitors and keywords') async research() { const [competitors, keywords] = await Promise.all([this.core.db.competitor.findMany({ orderBy: { name: 'asc' } }), this.core.db.keyword.findMany({ orderBy: { term: 'asc' } })]); return { competitors, keywords }; }
  @Post('competitors') @Perm('marketing.write') @Does('Record competitor research with its source', schemas.competitor) addCompetitor(@Body(new Zod(schemas.competitor)) b: In<'competitor'>) { return this.core.db.competitor.upsert({ where: { name: b.name }, create: b, update: { ...b, reviewedAt: new Date() } }); }
  @Delete('competitors/:id') @Perm('marketing.write') @Does('Delete a competitor') async dropCompetitor(@Param('id') id: string) { await this.core.db.competitor.delete({ where: { id } }); return { ok: true }; }
  @Post('keywords') @Perm('marketing.write') @Does('Add a target keyword', schemas.keyword) addKeyword(@Body(new Zod(schemas.keyword)) b: In<'keyword'>) { return this.core.db.keyword.create({ data: { ...b, targetPath: b.targetPath ?? null, notes: b.notes ?? null } }); }
  @Delete('keywords/:id') @Perm('marketing.write') @Does('Delete a keyword') async dropKeyword(@Param('id') id: string) { await this.core.db.keyword.delete({ where: { id } }); return { ok: true }; }

  @Get('performance') @Perm('marketing.read') @Does('First-party traffic and conversion figures')
  async performance(@Query('days') raw?: string) { const days = Math.min(365, Math.max(7, Number(raw) || 30)), since = new Date(Date.now() - days * 86_400_000); const rows = await this.core.db.metric.findMany({ where: { day: { gte: since } }, orderBy: { day: 'asc' } }); const totals: Record<string, number> = {}, sources: Record<string, number> = {}; for (const r of rows) { totals[r.name] = (totals[r.name] ?? 0) + r.count; if (r.name === 'visit') sources[r.source] = (sources[r.source] ?? 0) + r.count; } const v = totals.visit ?? 0; return { days, totals, sources, conversion: { visitToCheck: v ? (totals.verification ?? 0) / v : null, visitToSignup: v ? (totals.signup ?? 0) / v : null }, daily: rows.map((r) => ({ day: r.day, name: r.name, count: r.count })), note: 'Counts come from this site only. No cookies or visitor identifiers are used, so one person can count more than once.' }; }
}
@ApiTags('Public content') @Controller('metrics')
export class MetricsController {
  constructor(private readonly core: Core) {}
  @Post('visit') @Public() @Rate(120, 3600) @Does('Count a page visit without identifying the visitor')
  async visit(@Body('source') s: unknown) { const src = typeof s === 'string' && /^[a-z0-9._-]{1,40}$/.test(s) ? s : 'direct'; const known = ['direct', 'google', 'bing', 'linkedin', 'x', 'facebook', 'instagram', 'whatsapp', 'email', 'blog', 'partner']; await this.core.metric('visit', known.includes(src) ? src : 'other'); return { ok: true }; }
}
