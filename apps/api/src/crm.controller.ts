import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { CONTACT_STAGES, DEAL_STAGES, email as emailSchema, LEAD_SOURCES, schemas } from '@search-it/contracts';
import type { Prisma } from '@search-it/database';
import { parseCsv } from '@search-it/shared';
import { notify } from '@search-it/workers';
import { AppError, Core, notFound, type Actor } from './core.js';
import { strip } from './domains.controller.js';
import { Does, Me, pageOf, Perm, Public, Rate, Who, Zod, type Auth } from './http.js';

type S = typeof schemas; type In<K extends keyof S> = z.infer<S[K]>; type Q = Record<string, string | undefined>;
type Rule = In<'segment'>['rule'];
export const segmentWhere = (r: Rule): Prisma.ContactWhereInput => ({ ...(r.stage ? { stage: r.stage } : {}), ...(r.source ? { source: r.source } : {}), ...(r.tag ? { tags: { has: r.tag } } : {}), ...(r.consentedOnly ? { marketingConsent: true } : {}) });
const inList = (l: readonly string[], v?: string) => (v && l.includes(v) ? v : undefined);

@ApiTags('CRM') @Controller('crm')
export class CrmController {
  constructor(private readonly core: Core) {}
  private log(contactId: string, kind: string, body: string, actorId?: string | null) { return this.core.db.activity.create({ data: { contactId, kind, body, actorId: actorId ?? null } }); }

  @Get('summary') @Perm('crm.read') @Does('CRM report')
  async summary() {
    const db = this.core.db;
    const [byStage, bySource, deals, tickets, due, won, lost] = await Promise.all([db.contact.groupBy({ by: ['stage'], _count: true }), db.contact.groupBy({ by: ['source'], _count: true }), db.deal.groupBy({ by: ['stage', 'currency'], _count: true, _sum: { valueMinor: true } }), db.ticket.groupBy({ by: ['status'], _count: true }), db.followUp.count({ where: { doneAt: null, dueAt: { lte: new Date() } } }), db.deal.count({ where: { stage: 'WON' } }), db.deal.count({ where: { stage: 'LOST' } })]);
    return { byStage, bySource, deals, tickets, overdueFollowUps: due, winRate: won + lost ? won / (won + lost) : null };
  }
  @Get('contacts') @Perm('crm.read') @Does('List contacts')
  async contacts(@Query() q: Q) {
    const stage = inList(CONTACT_STAGES, q.stage), source = inList(LEAD_SOURCES, q.source), seg = q.segment ? await this.core.db.segment.findUnique({ where: { id: q.segment } }) : null;
    const where: Prisma.ContactWhereInput = { AND: [{ ...(stage ? { stage } : {}), ...(source ? { source } : {}), ...(q.q ? { OR: ['name', 'email', 'company'].map((f) => ({ [f]: { contains: q.q, mode: 'insensitive' } })) } : {}) }, seg ? segmentWhere(seg.rule as Rule) : {}] };
    const [total, items] = await Promise.all([this.core.db.contact.count({ where }), this.core.db.contact.findMany({ where, orderBy: { createdAt: 'desc' }, ...strip(pageOf(q)) })]); return { total, items };
  }
  @Get('contacts/:id') @Perm('crm.read') @Does('Contact with full history')
  async contact(@Param('id') id: string, @Who() who: Actor) {
    const c = await this.core.db.contact.findUnique({ where: { id }, include: { activities: { orderBy: { createdAt: 'desc' }, take: 200 }, deals: { orderBy: { createdAt: 'desc' } }, followUps: { orderBy: { dueAt: 'asc' } }, tickets: { select: { id: true, number: true, subject: true, status: true, createdAt: true } }, user: { select: { id: true, createdAt: true, subscription: true, invoices: { orderBy: { createdAt: 'desc' }, take: 20 } } } } });
    if (!c) throw notFound('That contact'); await this.core.audit(who, 'contact.viewed', id); return c;
  }
  @Post('contacts') @Perm('crm.write') @Does('Add a contact', schemas.contact)
  async add(@Body(new Zod(schemas.contact)) b: In<'contact'>, @Who() who: Actor) { const c = await this.core.db.contact.create({ data: { ...b, company: b.company ?? null, phone: b.phone ?? null, notes: b.notes ?? null, source: 'MANUAL' } }); await this.log(c.id, 'SYSTEM', `Added by staff. Lawful basis: ${b.lawfulBasis}`, who.id); await this.core.audit(who, 'contact.created', c.id); return c; }
  @Patch('contacts/:id') @Perm('crm.write') @Does('Update a contact', schemas.contactPatch)
  async patch(@Param('id') id: string, @Body(new Zod(schemas.contactPatch)) b: In<'contactPatch'>, @Who() who: Actor) {
    const before = await this.core.db.contact.findUnique({ where: { id } }); if (!before) throw notFound('That contact');
    const c = await this.core.db.contact.update({ where: { id }, data: b }); if (b.stage && b.stage !== before.stage) await this.log(id, 'STAGE', `Stage changed from ${before.stage} to ${b.stage}.`, who.id); await this.core.audit(who, 'contact.updated', id, { fields: Object.keys(b) }); return c;
  }
  @Delete('contacts/:id') @Perm('crm.write') @Does('Erase a contact')
  async erase(@Param('id') id: string, @Who() who: Actor) { await this.core.db.contact.delete({ where: { id } }); await this.core.audit(who, 'contact.erased', id); return { ok: true }; }
  @Post('contacts/import') @Perm('crm.write') @Rate(10, 3600) @Does('Import contacts you are authorised to hold (CSV: name, email, company, phone)', schemas.contactImport)
  async importCsv(@Body(new Zod(schemas.contactImport)) b: In<'contactImport'>, @Who() who: Actor) {
    const rows = parseCsv(b.csv); if (!rows.length || !('email' in rows[0]!)) throw new AppError(400, 'INVALID_CSV', 'The file needs a header row with at least name and email.');
    if (rows.length > 5000) throw new AppError(400, 'TOO_MANY', 'Import up to 5,000 rows at a time.');
    let created = 0, skipped = 0; const errors: { row: number; message: string }[] = [];
    for (const [i, r] of rows.entries()) {
      const e = emailSchema.safeParse(r.email); if (!e.success) { errors.push({ row: i + 2, message: 'The email is not valid.' }); continue; }
      if (await this.core.db.contact.findUnique({ where: { email: e.data } })) { skipped++; continue; }
      // Imported people have not opted in to marketing here, so consent always starts as false.
      const c = await this.core.db.contact.create({ data: { email: e.data, name: (r.name || e.data).slice(0, 120), company: r.company?.slice(0, 160) || null, phone: r.phone?.slice(0, 40) || null, source: 'IMPORT', lawfulBasis: b.lawfulBasis } }); await this.log(c.id, 'SYSTEM', `Imported. Lawful basis: ${b.lawfulBasis}`, who.id); created++;
    }
    await this.core.audit(who, 'contact.imported', null, { created, skipped, errors: errors.length, lawfulBasis: b.lawfulBasis }); return { created, skipped, errors: errors.slice(0, 50) };
  }
  @Post('contacts/:id/activities') @Perm('crm.write') @Does('Log a note, call or meeting', schemas.activity)
  activity(@Param('id') id: string, @Body(new Zod(schemas.activity)) b: In<'activity'>, @Who() who: Actor) { return this.log(id, b.kind, b.body, who.id); }

  @Get('deals') @Perm('crm.read') @Does('Sales pipeline')
  async deals() { return { stages: DEAL_STAGES, items: await this.core.db.deal.findMany({ orderBy: { updatedAt: 'desc' }, take: 500, include: { contact: { select: { id: true, name: true, company: true } } } }) }; }
  @Post('deals') @Perm('crm.write') @Does('Add a deal', schemas.deal)
  async addDeal(@Body(new Zod(schemas.deal)) b: In<'deal'>, @Who() who: Actor) { const d = await this.core.db.deal.create({ data: b }); await this.log(b.contactId, 'DEAL', `Deal “${b.title}” created.`, who.id); return d; }
  @Patch('deals/:id') @Perm('crm.write') @Does('Move or edit a deal', schemas.dealPatch)
  async patchDeal(@Param('id') id: string, @Body(new Zod(schemas.dealPatch)) b: In<'dealPatch'>, @Who() who: Actor) { const d = await this.core.db.deal.update({ where: { id }, data: { ...b, ...(b.stage ? { closedAt: ['WON', 'LOST'].includes(b.stage) ? new Date() : null } : {}) } }); if (b.stage) await this.log(d.contactId, 'DEAL', `Deal “${d.title}” moved to ${b.stage}.`, who.id); return d; }

  @Get('follow-ups') @Perm('crm.read') @Does('Open follow-ups')
  followUps() { return this.core.db.followUp.findMany({ where: { doneAt: null }, orderBy: { dueAt: 'asc' }, take: 200, include: { contact: { select: { id: true, name: true } } } }); }
  @Post('follow-ups') @Perm('crm.write') @Does('Schedule a follow-up', schemas.followUp)
  addFollowUp(@Body(new Zod(schemas.followUp)) b: In<'followUp'>, @Me() me: Auth) { return this.core.db.followUp.create({ data: { ...b, dueAt: new Date(b.dueAt), ownerId: me.user.id } }); }
  @Post('follow-ups/:id/done') @Perm('crm.write') @Does('Complete a follow-up')
  async done(@Param('id') id: string, @Who() who: Actor) { const f = await this.core.db.followUp.update({ where: { id }, data: { doneAt: new Date() } }); await this.log(f.contactId, 'FOLLOW_UP', `Completed: ${f.title}`, who.id); return f; }

  @Get('segments') @Perm('crm.read') @Does('Customer segments with live counts')
  async segments() { const s = await this.core.db.segment.findMany({ orderBy: { name: 'asc' } }); return Promise.all(s.map(async (x) => ({ ...x, count: await this.core.db.contact.count({ where: segmentWhere(x.rule as Rule) }) }))); }
  @Post('segments') @Perm('crm.write') @Does('Create a segment', schemas.segment)
  addSegment(@Body(new Zod(schemas.segment)) b: In<'segment'>) { return this.core.db.segment.create({ data: b }); }
  @Delete('segments/:id') @Perm('crm.write') @Does('Delete a segment')
  async dropSegment(@Param('id') id: string) { await this.core.db.segment.delete({ where: { id } }); return { ok: true }; }

  @Get('tickets') @Perm('crm.read') @Does('Support queue')
  async tickets(@Query() q: Q) { const where = q.status ? { status: q.status } : { status: { not: 'CLOSED' } }; return { total: await this.core.db.ticket.count({ where }), items: await this.core.db.ticket.findMany({ where, orderBy: { updatedAt: 'desc' }, ...strip(pageOf(q)), include: { user: { select: { name: true, email: true } }, contact: { select: { name: true, email: true } }, _count: { select: { messages: true } } } }) }; }
  @Get('tickets/:id') @Perm('crm.read') @Does('Ticket with messages')
  async ticket(@Param('id') id: string) { const t = await this.core.db.ticket.findUnique({ where: { id }, include: { messages: { orderBy: { createdAt: 'asc' } }, user: { select: { name: true, email: true } }, contact: { select: { id: true, name: true, email: true } } } }); if (!t) throw notFound('That ticket'); return t; }
  @Post('tickets/:id/reply') @Perm('crm.write') @Does('Reply or add an internal note', schemas.ticketReply)
  async reply(@Param('id') id: string, @Body(new Zod(schemas.ticketReply)) b: In<'ticketReply'>, @Who() who: Actor) {
    const t = await this.core.db.ticket.update({ where: { id }, data: b.internal ? { updatedAt: new Date() } : { status: 'PENDING' } }); const m = await this.core.db.ticketMessage.create({ data: { ticketId: id, authorId: who.id, staff: true, internal: b.internal, body: b.body } });
    if (!b.internal && t.userId) await notify(this.core.db, t.userId, { title: `Reply to ticket #${t.number}`, body: t.subject, href: '/app/support', email: true }); return m;
  }
  @Patch('tickets/:id') @Perm('crm.write') @Does('Change ticket status or priority', schemas.ticketPatch)
  async patchTicket(@Param('id') id: string, @Body(new Zod(schemas.ticketPatch)) b: In<'ticketPatch'>, @Who() who: Actor) { const t = await this.core.db.ticket.update({ where: { id }, data: b }); await this.core.audit(who, 'ticket.updated', id, b); return t; }
}

@ApiTags('Support') @Controller()
export class SupportController {
  constructor(private readonly core: Core) {}
  @Post('contact') @Public() @Rate(5, 3600) @Does('Send a message from the public contact page', schemas.contactForm)
  async form(@Body(new Zod(schemas.contactForm)) b: In<'contactForm'>) {
    const c = await this.core.db.contact.upsert({ where: { email: b.email }, create: { email: b.email, name: b.name, company: b.company || null, source: 'CONTACT_FORM', lawfulBasis: 'Consent: the person sent a message asking for a reply' }, update: {} });
    const t = await this.core.db.ticket.create({ data: { subject: `Message from ${b.name}`, contactId: c.id, messages: { create: { body: b.message } } } });
    await this.core.db.activity.create({ data: { contactId: c.id, kind: 'CONTACT_FORM', body: b.message.slice(0, 1000) } }); await this.core.metric('contact_form'); return { ok: true, number: t.number };
  }
  @Get('my/tickets') @Does('My support tickets')
  mine(@Me() me: Auth) { return this.core.db.ticket.findMany({ where: { userId: me.user.id }, orderBy: { updatedAt: 'desc' }, include: { messages: { where: { internal: false }, orderBy: { createdAt: 'asc' }, select: { id: true, body: true, staff: true, createdAt: true } } } }); }
  @Post('my/tickets') @Rate(20, 3600) @Does('Open a support ticket', schemas.ticket)
  async open(@Body(new Zod(schemas.ticket)) b: In<'ticket'>, @Me() me: Auth) { const c = await this.core.db.contact.findUnique({ where: { userId: me.user.id } }); const t = await this.core.db.ticket.create({ data: { subject: b.subject, priority: b.priority, userId: me.user.id, contactId: c?.id ?? null, messages: { create: { body: b.body, authorId: me.user.id } } } }); if (c) await this.core.db.activity.create({ data: { contactId: c.id, kind: 'TICKET', body: `Opened ticket #${t.number}: ${b.subject}` } }); return t; }
  @Post('my/tickets/:id/reply') @Rate(60, 3600) @Does('Reply to my ticket', schemas.ticketReply)
  async reply(@Param('id') id: string, @Body(new Zod(schemas.ticketReply)) b: In<'ticketReply'>, @Me() me: Auth) { const t = await this.core.db.ticket.findFirst({ where: { id, userId: me.user.id } }); if (!t) throw notFound('That ticket'); await this.core.db.ticket.update({ where: { id }, data: { status: 'OPEN' } }); return this.core.db.ticketMessage.create({ data: { ticketId: id, authorId: me.user.id, body: b.body } }); }
}
