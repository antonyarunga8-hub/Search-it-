import { Body, Controller, Get, Injectable, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { ENTITLEMENTS, schemas, type VerificationReport } from '@search-it/contracts';
import { HELP_ARTICLES, normalizeDomain, searchHelp } from '@search-it/shared';
import { answerQuestion, draft, explainReport, ruleBasedExplanation, type AiProvider, type AiResult, type DraftKind, AiUnavailableError } from '@search-it/ai';
import type { Prisma } from '@search-it/database';
import { AppError, Core, notFound, type Actor } from './core.js';
import { Does, Me, Perm, planOf, Public, Rate, Who, Zod, type Auth } from './http.js';

type S = typeof schemas; type In<K extends keyof S> = z.infer<S[K]>;

/** Every model call passes through here: on/off switch, budgets, per-person limits, cost record. */
@Injectable()
export class AiGate {
  constructor(private readonly core: Core) {}
  async available() { return !!this.core.ai && (await this.core.settings()).aiEnabled; }
  async monthSpendMicroUsd() { const n = new Date(); return (await this.core.db.aiUsage.aggregate({ _sum: { costMicroUsd: true }, where: { createdAt: { gte: new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1)) } } }))._sum.costMicroUsd ?? 0; }
  async use<T>(userId: string, feature: string, call: (p: AiProvider) => Promise<AiResult<T>>): Promise<AiResult<T>> {
    const s = await this.core.settings(), p = this.core.ai;
    if (!p) throw new AiUnavailableError('AI_NOT_CONFIGURED', 'The AI provider has not been connected yet.');
    if (!s.aiEnabled) throw new AiUnavailableError('AI_NOT_CONFIGURED', 'AI features are switched off by the administrator.');
    if ((await this.monthSpendMicroUsd()) >= s.aiMonthlyBudgetUsd * 1_000_000) throw new AppError(429, 'AI_BUDGET_REACHED', 'The AI budget for this month has been used.');
    const limit = ENTITLEMENTS[await planOf(this.core, userId)].aiPerDay;
    if (!(await this.core.hit(`ai:${userId}`, limit, 86_400)).ok) throw new AppError(402, 'PLAN_LIMIT', `Your plan includes ${limit} AI requests a day.`);
    try {
      const r = await call(p);
      await this.core.db.aiUsage.create({ data: { userId, feature, provider: r.provider, model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costMicroUsd: r.costMicroUsd, outcome: 'OK' } });
      return r;
    } catch (e) { await this.core.db.aiUsage.create({ data: { userId, feature, provider: p.id, model: p.model, inputTokens: 0, outputTokens: 0, costMicroUsd: 0, outcome: e instanceof AiUnavailableError ? e.code : 'ERROR' } }); throw e; }
  }
}

@ApiTags('AI') @Controller('ai')
export class AiController {
  constructor(private readonly core: Core, private readonly gate: AiGate) {}

  @Get('explain/:domain') @Public() @Rate(60, 3600) @Does('Explain the latest report. Uses rules when AI is unavailable or the visitor is signed out.')
  async explain(@Param('domain') raw: string, @Me() me?: Auth, @Query('ai') want?: string) {
    const v = await this.core.db.verification.findFirst({ where: { domain: { name: normalizeDomain(raw).hostname } }, orderBy: { completedAt: 'desc' } });
    if (!v) throw new AppError(404, 'NOT_CHECKED', 'This domain has not been checked yet.');
    const report = v.report as unknown as VerificationReport, aiAvailable = await this.gate.available();
    if (want === 'true') { if (!me) throw new AppError(401, 'SIGN_IN_REQUIRED', 'Sign in to ask the AI for an explanation.'); const r = await this.gate.use(me.user.id, 'EXPLAIN', (p) => explainReport(p, report)); return { mode: 'AI', model: r.model, aiAvailable, explanation: r.data }; }
    return { mode: 'RULES', aiAvailable, explanation: ruleBasedExplanation(report) };
  }
  @Post('ask') @Public() @Rate(40, 3600) @Does('Ask the assistant. Returns matching help articles when AI is unavailable.', schemas.ask)
  async ask(@Body(new Zod(schemas.ask)) b: In<'ask'>, @Me() me?: Auth) {
    const articles = searchHelp(b.question, 4), cards = articles.map(({ id, title, summary }) => ({ id, title, summary }));
    if (!me || !(await this.gate.available())) return { mode: 'HELP_SEARCH', reason: me ? 'AI_NOT_CONFIGURED' : 'SIGNED_OUT', articles: cards };
    const v = b.domain ? await this.core.db.verification.findFirst({ where: { domain: { name: normalizeDomain(b.domain).hostname } }, orderBy: { completedAt: 'desc' } }) : null;
    const r = await this.gate.use(me.user.id, 'ASSISTANT', (p) => answerQuestion(p, b.question, { articles: (articles.length ? articles : HELP_ARTICLES.slice(0, 5)).map((a) => ({ id: a.id, title: a.title, body: a.body })), report: (v?.report as unknown as VerificationReport) ?? null }));
    return { mode: 'AI', model: r.model, answer: r.data.answer, suggestSupport: r.data.suggestSupport, articles: HELP_ARTICLES.filter((a) => r.data.usedArticles.includes(a.id)).map(({ id, title, summary }) => ({ id, title, summary })) };
  }
  @Post('monitor-summary') @Rate(20, 3600) @Does('Summarise recent changes on my monitored domains')
  async monitorSummary(@Me() me: Auth) {
    const alerts = await this.core.db.alert.findMany({ where: { monitor: { userId: me.user.id } }, orderBy: { createdAt: 'desc' }, take: 50, select: { kind: true, severity: true, message: true, createdAt: true, monitor: { select: { domain: { select: { name: true } } } } } });
    if (!alerts.length) throw new AppError(409, 'NOTHING_TO_SUMMARISE', 'No changes have been found yet.');
    const r = await this.gate.use(me.user.id, 'MONITOR_SUMMARY', (p) => draft(p, 'MONITOR_SUMMARY', alerts)); return { model: r.model, ...(r.data as object) };
  }

  /* ---- Staff drafts. Nothing takes effect until a person approves it. ---- */
  @Get('proposals') @Perm('ai.admin') @Does('AI drafts awaiting a decision')
  proposals() { return this.core.db.aiProposal.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }); }
  @Post('proposals') @Perm('ai.admin') @Rate(60, 3600) @Does('Ask the AI for a draft', schemas.aiDraft)
  async propose(@Body(new Zod(schemas.aiDraft)) b: In<'aiDraft'>, @Me() me: Auth, @Who() who: Actor) {
    const data = await this.source(b.kind, b.targetId), r = await this.gate.use(me.user.id, b.kind, (p) => draft(p, b.kind as DraftKind, data, b.instructions));
    const row = await this.core.db.aiProposal.create({ data: { kind: b.kind, targetId: b.targetId ?? null, content: r.data as Prisma.InputJsonValue, model: r.model, requestedBy: me.user.id } });
    await this.core.audit(who, 'ai.draft_created', row.id, { kind: b.kind, model: r.model }); return row;
  }
  @Post('proposals/:id/decision') @Perm('ai.admin') @Does('Approve or reject an AI draft', schemas.aiDecision)
  async decide(@Param('id') id: string, @Body(new Zod(schemas.aiDecision)) b: In<'aiDecision'>, @Me() me: Auth, @Who() who: Actor) {
    const r = await this.core.db.aiProposal.updateMany({ where: { id, status: 'PENDING' }, data: { status: b.decision, note: b.note ?? null, decidedBy: me.user.id, decidedAt: new Date() } });
    if (!r.count) throw new AppError(409, 'ALREADY_DECIDED', 'This draft was already decided.');
    const p = await this.core.db.aiProposal.findUniqueOrThrow({ where: { id } }), c = p.content as any;
    if (b.decision === 'APPROVED' && p.targetId) {
      if (p.kind === 'LEAD_CLASSIFICATION') await this.core.db.contact.update({ where: { id: p.targetId }, data: { aiScore: c.rating, aiReason: c.reason } });
      if (p.kind === 'TICKET_REPLY') await this.core.db.ticketMessage.create({ data: { ticketId: p.targetId, authorId: me.user.id, staff: true, body: c.reply } });
    }
    await this.core.audit(who, `ai.draft_${b.decision.toLowerCase()}`, id, { kind: p.kind }); return { ok: true };
  }
  private async source(kind: string, id?: string): Promise<unknown> {
    const db = this.core.db;
    if (kind === 'LEAD_CLASSIFICATION') { const c = await db.contact.findUnique({ where: { id: id ?? '' }, include: { activities: { take: 30, orderBy: { createdAt: 'desc' } }, deals: true } }); if (!c) throw notFound('That contact'); return { company: c.company, stage: c.stage, source: c.source, tags: c.tags, notes: c.notes, activities: c.activities.map((a) => ({ kind: a.kind, body: a.body, at: a.createdAt })), deals: c.deals.map((d) => ({ stage: d.stage, title: d.title })) }; }
    if (kind === 'CAMPAIGN_BRIEF') { const c = await db.campaign.findUnique({ where: { id: id ?? '' }, include: { entries: { take: 20 } } }); if (!c) throw notFound('That campaign'); return { name: c.name, kind: c.kind, objective: c.objective, audience: c.audience, entries: c.entries.map((e) => ({ title: e.title, brief: e.brief, channel: e.channel })) }; }
    if (kind === 'TICKET_REPLY') { const t = await db.ticket.findUnique({ where: { id: id ?? '' }, include: { messages: { where: { internal: false } } } }); if (!t) throw notFound('That ticket'); return { subject: t.subject, messages: t.messages.map((m) => ({ from: m.staff ? 'staff' : 'customer', body: m.body })), articles: searchHelp(t.subject, 3).map((a) => ({ title: a.title, body: a.body })) }; }
    const since = new Date(Date.now() - 7 * 86_400_000);
    if (kind === 'MONITOR_SUMMARY') return db.alert.findMany({ where: { createdAt: { gte: since } }, take: 100, select: { kind: true, severity: true, message: true } });
    return { period: 'last 7 days', signups: await db.user.count({ where: { createdAt: { gte: since } } }), checks: await db.verification.groupBy({ by: ['risk'], _count: true, where: { completedAt: { gte: since } } }), openTickets: await db.ticket.count({ where: { status: 'OPEN' } }), securityEvents: await db.securityEvent.groupBy({ by: ['kind', 'severity'], _count: true, where: { createdAt: { gte: since } } }), openIncidents: await db.incident.count({ where: { status: { not: 'RESOLVED' } } }), failedPayments: await db.payment.count({ where: { status: 'FAILED', createdAt: { gte: since } } }) };
  }
}
