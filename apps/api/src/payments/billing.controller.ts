import { Body, Controller, Get, Headers, HttpCode, Injectable, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { ENTITLEMENTS, PLAN_IDS, schemas, type PaymentProviderId, type PlanId } from '@search-it/contracts';
import { Prisma } from '@search-it/database';
import { nextInvoiceNumber, notify } from '@search-it/workers';
import { AppError, Core, notFound, type Actor } from '../core.js';
import { safeEqual, sha256 } from '../crypto.js';
import { strip } from '../domains.controller.js';
import { Does, Elevated, Me, NoCsrf, pageOf, Perm, planOf, Public, Rate, Who, Zod, type AppRequest, type Auth } from '../http.js';
import { live, mpesa, PROVIDERS, paypal, ready, stripe, toMinor } from './providers.js';

type S = typeof schemas; type In<K extends keyof S> = z.infer<S[K]>; type Q = Record<string, string | undefined>;
const SYSTEM: Actor = { id: null, email: 'payment provider' };
const addMonth = (d: Date) => { const n = new Date(d); const day = n.getUTCDate(); n.setUTCDate(1); n.setUTCMonth(n.getUTCMonth() + 1); n.setUTCDate(Math.min(day, new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 0)).getUTCDate())); return n; };

@Injectable()
export class BillingService {
  constructor(readonly core: Core) {}
  /**
   * The only place a payment can become successful. Runs in one transaction, locks the payment row,
   * and refuses any amount or currency that differs from the invoice.
   */
  async settle(paymentId: string, x: { ref: string; amountMinor: number; currency: string; receipt?: string; periodEnd?: Date; subscriptionRef?: string; actor?: Actor }): Promise<'SETTLED' | 'ALREADY' | 'MISMATCH'> {
    const out = await this.core.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Payment" WHERE "id" = ${paymentId} FOR UPDATE`;
      const p = await tx.payment.findUnique({ where: { id: paymentId }, include: { invoice: true } }); if (!p) throw notFound('That payment');
      if (p.status === 'SUCCEEDED') return { r: 'ALREADY' as const, p };
      if (p.amountMinor !== x.amountMinor || p.currency !== x.currency.toUpperCase()) { await tx.payment.update({ where: { id: p.id }, data: { status: 'FAILED', failureReason: 'The amount or currency did not match the invoice.' } }); return { r: 'MISMATCH' as const, p }; }
      await tx.payment.update({ where: { id: p.id }, data: { status: 'SUCCEEDED', providerRef: x.ref, receipt: x.receipt ?? null, failureReason: null } });
      await tx.invoice.update({ where: { id: p.invoiceId }, data: { status: 'PAID', paidAt: new Date() } });
      const s = await tx.subscription.findUnique({ where: { userId: p.invoice.userId } }), now = new Date();
      const extend = s && s.planId === p.invoice.planId && ['ACTIVE', 'PAST_DUE'].includes(s.status) && s.currentPeriodEnd > now;
      const start = extend ? s.currentPeriodEnd : now, data = { planId: p.invoice.planId, status: 'ACTIVE', provider: p.provider, providerRef: x.subscriptionRef ?? (s?.provider === p.provider ? s.providerRef : null), currentPeriodStart: start, currentPeriodEnd: x.periodEnd ?? addMonth(start), cancelAtPeriodEnd: false, failedAttempts: 0 };
      await tx.subscription.upsert({ where: { userId: p.invoice.userId }, create: { userId: p.invoice.userId, ...data }, update: data });
      return { r: 'SETTLED' as const, p };
    });
    const actor = x.actor ?? SYSTEM;
    if (out.r === 'SETTLED') { await this.core.audit(actor, 'payment.settled', paymentId, { provider: out.p.provider, ref: x.ref, amountMinor: x.amountMinor, currency: x.currency, livemode: out.p.livemode }); await notify(this.core.db, out.p.invoice.userId, { title: 'Payment received', body: `Invoice ${out.p.invoice.number} is paid.${out.p.livemode ? '' : ' This was a sandbox payment; no real money moved.'}`, href: '/app/billing', email: true }); await this.core.metric('payment'); }
    if (out.r === 'MISMATCH') { await this.core.security('PAYMENT_MISMATCH', 'HIGH', `A payment did not match its invoice (${out.p.invoice.number}).`); await this.core.audit(actor, 'payment.mismatch', paymentId, { got: x.amountMinor, currency: x.currency }); }
    return out.r;
  }
  async fail(paymentId: string, reason: string) { const r = await this.core.db.payment.updateMany({ where: { id: paymentId, status: 'PENDING' }, data: { status: 'FAILED', failureReason: reason.slice(0, 300) } }); if (r.count) await this.core.audit(SYSTEM, 'payment.failed', paymentId, { reason }); }
  /** Records an event once. Returns null when the same event was already handled. */
  async receive(provider: string, eventId: string, type: string, payload: unknown) {
    try { return await this.core.db.webhookEvent.create({ data: { provider, eventId, type, payload: payload as Prisma.InputJsonValue } }); }
    catch (e) { if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e; const old = await this.core.db.webhookEvent.findUniqueOrThrow({ where: { provider_eventId: { provider, eventId } } }); return old.status === 'FAILED' ? old : null; }
  }
  async handle(provider: string, eventId: string, type: string, payload: unknown, fn: () => Promise<boolean>) {
    const ev = await this.receive(provider, eventId, type, payload); if (!ev) return { received: true, duplicate: true };
    try { const used = await fn(); await this.core.db.webhookEvent.update({ where: { id: ev.id }, data: { status: used ? 'PROCESSED' : 'IGNORED', processedAt: new Date(), error: null } }); return { received: true }; }
    catch (e) { await this.core.db.webhookEvent.update({ where: { id: ev.id }, data: { status: 'FAILED', error: (e as Error).message.slice(0, 500) } }); throw e; }
  }
  async stripeEvent(e: any): Promise<boolean> {
    const o = e.data?.object ?? {}, db = this.core.db;
    if (!!e.livemode !== live()) return false;
    if (e.type === 'invoice.paid' || e.type === 'invoice.payment_succeeded') {
      const sub = o.subscription ?? o.parent?.subscription_details?.subscription, first = o.subscription_details?.metadata?.payment_id ?? o.parent?.subscription_details?.metadata?.payment_id ?? o.lines?.data?.[0]?.metadata?.payment_id, end = o.lines?.data?.[0]?.period?.end, ref = o.payment_intent ?? o.payments?.data?.[0]?.payment?.payment_intent ?? o.id;
      const existing = first ? await db.payment.findUnique({ where: { id: first } }) : null;
      let pid = existing && existing.status !== 'SUCCEEDED' ? existing.id : null;
      if (!pid) {
        // A renewal: Stripe has charged again, so record a new invoice and payment for the new period.
        if (await db.payment.findUnique({ where: { provider_providerRef: { provider: 'STRIPE', providerRef: ref } } })) return true;
        const s = sub ? await db.subscription.findFirst({ where: { provider: 'STRIPE', providerRef: sub } }) : null; if (!s) return false;
        const inv = await db.invoice.create({ data: { number: await nextInvoiceNumber(db), userId: s.userId, planId: s.planId, amountMinor: o.amount_paid, currency: String(o.currency).toUpperCase(), livemode: live(), dueAt: new Date() } });
        pid = (await db.payment.create({ data: { invoiceId: inv.id, provider: 'STRIPE', amountMinor: o.amount_paid, currency: inv.currency, livemode: live() } })).id;
      }
      await this.settle(pid, { ref, amountMinor: o.amount_paid, currency: o.currency, ...(end ? { periodEnd: new Date(end * 1000) } : {}), ...(sub ? { subscriptionRef: sub } : {}), ...(o.number ? { receipt: o.number } : {}) }); return true;
    }
    if (e.type === 'invoice.payment_failed') { const sub = o.subscription ?? o.parent?.subscription_details?.subscription, s = sub ? await db.subscription.findFirst({ where: { provider: 'STRIPE', providerRef: sub } }) : null; if (!s) return false; await db.subscription.update({ where: { id: s.id }, data: { status: 'PAST_DUE', failedAttempts: { increment: 1 } } }); await notify(db, s.userId, { title: 'Your payment did not go through', body: 'Check your card details. We will try again automatically.', href: '/app/billing', email: true }); await this.core.audit(SYSTEM, 'subscription.payment_failed', s.id); return true; }
    if (e.type === 'customer.subscription.deleted') { const s = await db.subscription.findFirst({ where: { provider: 'STRIPE', providerRef: o.id } }); if (!s) return false; await db.subscription.update({ where: { id: s.id }, data: { status: 'CANCELLED' } }); await this.core.audit(SYSTEM, 'subscription.cancelled', s.id); return true; }
    if (e.type === 'checkout.session.expired' && o.client_reference_id) { await this.fail(o.client_reference_id, 'The payment page expired.'); return true; }
    return false;
  }
}

@ApiTags('Billing') @Controller()
export class BillingController {
  constructor(private readonly core: Core, private readonly billing: BillingService) {}
  @Get('plans') @Public() @Does('Plans, limits and available payment methods')
  async plans() { const rows = await this.core.db.plan.findMany(); return { mode: live() ? 'production' : 'sandbox', plans: PLAN_IDS.map((id) => { const p = rows.find((r) => r.id === id); return { id, name: p?.name ?? id, priceMinor: id === 'FREE' ? 0 : p?.priceMinor ?? null, currency: p?.currency ?? 'USD', purchasable: id !== 'FREE' && !!p?.active && !!p.priceMinor && Object.values(PROVIDERS).some(ready), entitlements: ENTITLEMENTS[id] }; }), methods: Object.values(PROVIDERS).map((p) => ({ id: p.id, name: p.name, methods: p.methods, state: p.status().state, detail: p.status().detail })) }; }
  @Get('my/billing') @Does('My subscription and invoices')
  async mine(@Me() me: Auth) { return { plan: await planOf(this.core, me.user.id), subscription: await this.core.db.subscription.findUnique({ where: { userId: me.user.id } }), invoices: await this.core.db.invoice.findMany({ where: { userId: me.user.id }, orderBy: { createdAt: 'desc' }, take: 50, include: { payments: { orderBy: { createdAt: 'desc' }, select: { id: true, provider: true, status: true, receipt: true, failureReason: true, createdAt: true, refunds: { select: { amountMinor: true, status: true, createdAt: true } } } } } }) }; }
  @Post('my/billing/checkout') @Rate(20, 3600) @Does('Start paying for a plan', schemas.checkout)
  async checkout(@Body(new Zod(schemas.checkout)) b: In<'checkout'>, @Me() me: Auth, @Who() who: Actor) {
    const plan = await this.core.db.plan.findUnique({ where: { id: b.plan } }), p = PROVIDERS[b.provider];
    if (!plan?.active || !plan.priceMinor) throw new AppError(409, 'PLAN_NOT_FOR_SALE', 'This plan is not on sale yet.');
    if (!ready(p)) throw new AppError(503, 'PROVIDER_NOT_CONFIGURED', `${p.name} is not connected, so it cannot take payments yet.`);
    const sub = await this.core.db.subscription.findUnique({ where: { userId: me.user.id } });
    if (sub?.provider === 'STRIPE' && ['ACTIVE', 'PAST_DUE'].includes(sub.status) && !sub.cancelAtPeriodEnd) throw new AppError(409, 'ALREADY_SUBSCRIBED', 'You already have a plan that renews by card. Cancel it first, then choose a new one.');
    const open = await this.core.db.invoice.findFirst({ where: { userId: me.user.id, planId: plan.id, status: 'OPEN', amountMinor: plan.priceMinor, currency: plan.currency, livemode: live() }, orderBy: { createdAt: 'desc' } });
    const inv = open ?? (await this.core.db.invoice.create({ data: { number: await nextInvoiceNumber(this.core.db), userId: me.user.id, planId: plan.id, amountMinor: plan.priceMinor, currency: plan.currency, livemode: live(), dueAt: new Date(Date.now() + 7 * 86_400_000) } }));
    const pay = await this.core.db.payment.create({ data: { invoiceId: inv.id, provider: p.id, amountMinor: inv.amountMinor, currency: inv.currency, livemode: live() } });
    try {
      const r = await p.checkout({ paymentId: pay.id, invoiceNumber: inv.number, planName: plan.name, amountMinor: inv.amountMinor, currency: inv.currency, email: me.user.email, ...(b.phone ? { phone: b.phone } : {}), returnUrl: `${this.core.appUrl}/app/billing`, apiUrl: this.core.appUrl });
      if (r.ref) await this.core.db.payment.update({ where: { id: pay.id }, data: { providerRef: r.ref } });
      await this.core.audit(who, 'checkout.started', inv.number, { provider: p.id, livemode: live() }); return { ...r, paymentId: pay.id, invoiceNumber: inv.number, amountMinor: inv.amountMinor, currency: inv.currency, livemode: live() };
    } catch (e) { await this.billing.fail(pay.id, e instanceof AppError ? e.message : 'The payment could not be started.'); throw e; }
  }
  @Post('my/billing/paypal/:order/capture') @Rate(30, 3600) @Does('Finish a PayPal payment after approval')
  async capture(@Param('order') order: string, @Me() me: Auth) { const p = await this.core.db.payment.findFirst({ where: { provider: 'PAYPAL', providerRef: order, invoice: { userId: me.user.id } } }); if (!p) throw notFound('That payment'); if (p.status === 'SUCCEEDED') return { status: 'SUCCEEDED' }; const c = await paypal.capture(order); if (!c || c.paymentId !== p.id) return { status: 'PENDING' }; return { status: (await this.billing.settle(p.id, { ref: c.captureId, amountMinor: c.amountMinor, currency: c.currency })) === 'MISMATCH' ? 'FAILED' : 'SUCCEEDED' }; }
  @Get('my/billing/payments/:id') @Does('Payment status')
  async status(@Param('id') id: string, @Me() me: Auth) { const p = await this.core.db.payment.findFirst({ where: { id, invoice: { userId: me.user.id } }, select: { status: true, failureReason: true } }); if (!p) throw notFound('That payment'); return p; }
  @Post('my/billing/cancel') @Does('Cancel at the end of the paid period')
  async cancel(@Me() me: Auth, @Who() who: Actor) { const s = await this.core.db.subscription.findUnique({ where: { userId: me.user.id } }); if (!s || !['ACTIVE', 'PAST_DUE'].includes(s.status)) throw new AppError(409, 'NO_SUBSCRIPTION', 'There is no active plan to cancel.'); if (s.provider === 'STRIPE' && s.providerRef) await stripe.cancel(s.providerRef); await this.core.db.subscription.update({ where: { id: s.id }, data: { cancelAtPeriodEnd: true } }); await this.core.audit(who, 'subscription.cancel_requested', s.id); return { endsAt: s.currentPeriodEnd }; }

  /* ---- Provider callbacks ---- */
  @Post('webhooks/stripe') @Public() @NoCsrf() @HttpCode(200) @Does('Stripe events (signature required)')
  async onStripe(@Req() req: AppRequest, @Headers('stripe-signature') sig?: string) { const e = stripe.verify(req.rawBody ?? Buffer.alloc(0), sig); if (!e) { await this.core.security('WEBHOOK_REJECTED', 'HIGH', 'A Stripe event had an invalid signature.', { ip: req.ip }); throw new AppError(400, 'BAD_SIGNATURE', 'The signature is not valid.'); } return this.billing.handle('STRIPE', e.id, e.type, e, () => this.billing.stripeEvent(e)); }
  @Post('webhooks/paypal') @Public() @NoCsrf() @HttpCode(200) @Does('PayPal events (verified with PayPal)')
  async onPaypal(@Req() req: AppRequest, @Body() e: any) {
    if (!ready(paypal)) throw new AppError(503, 'PROVIDER_NOT_CONFIGURED', 'PayPal is not connected.');
    if (!e?.id || !(await paypal.verify(req.headers as Record<string, unknown>, e))) { await this.core.security('WEBHOOK_REJECTED', 'HIGH', 'A PayPal event could not be verified.', { ip: req.ip }); throw new AppError(400, 'BAD_SIGNATURE', 'The signature is not valid.'); }
    return this.billing.handle('PAYPAL', String(e.id), String(e.event_type), e, async () => { const r = e.resource ?? {}; if (e.event_type === 'PAYMENT.CAPTURE.COMPLETED' && r.custom_id) { await this.billing.settle(String(r.custom_id), { ref: r.id, amountMinor: toMinor(r.amount.value), currency: r.amount.currency_code }); return true; } if (e.event_type === 'PAYMENT.CAPTURE.DENIED' && r.custom_id) { await this.billing.fail(String(r.custom_id), 'PayPal declined the payment.'); return true; } return false; });
  }
  @Post('webhooks/mpesa/:secret') @Public() @NoCsrf() @HttpCode(200) @Does('M-Pesa result (confirmed with Safaricom)')
  async onMpesa(@Param('secret') secret: string, @Body() b: any, @Req() req: AppRequest) {
    if (!ready(mpesa) || !safeEqual(secret, process.env.MPESA_CALLBACK_SECRET ?? '')) { await this.core.security('WEBHOOK_REJECTED', 'HIGH', 'An M-Pesa callback used a wrong address.', { ip: req.ip }); throw notFound('That address'); }
    const cb = b?.Body?.stkCallback, id = String(cb?.CheckoutRequestID ?? ''), pay = id ? await this.core.db.payment.findUnique({ where: { provider_providerRef: { provider: 'MPESA', providerRef: id } } }) : null; if (!pay) return { ResultCode: 0, ResultDesc: 'Accepted' };
    await this.billing.handle('MPESA', `${id}:${sha256(JSON.stringify(cb)).slice(0, 16)}`, `stk.${cb.ResultCode}`, b, async () => { const state = await mpesa.confirm(id); if (state === 'PENDING') throw new Error('Safaricom has not confirmed this payment yet.'); if (state === 'FAILED') { await this.billing.fail(pay.id, String(cb.ResultDesc ?? 'The payment was not completed.')); return true; } const item = (n: string) => cb.CallbackMetadata?.Item?.find((i: any) => i.Name === n)?.Value; await this.billing.settle(pay.id, { ref: id, amountMinor: Math.round(Number(item('Amount') ?? 0) * 100), currency: 'KES', receipt: String(item('MpesaReceiptNumber') ?? '') }); return true; });
    return { ResultCode: 0, ResultDesc: 'Accepted' };
  }

  /* ---- Finance staff ---- */
  @Get('admin/billing') @Perm('billing.read') @Does('Revenue, subscriptions and reconciliation status')
  async admin() {
    const db = this.core.db, [subs, paid, refunds, open, failed, unreconciled, hooks, plans] = await Promise.all([db.subscription.groupBy({ by: ['planId', 'status'], _count: true }), db.payment.groupBy({ by: ['currency', 'livemode'], where: { status: 'SUCCEEDED' }, _sum: { amountMinor: true }, _count: true }), db.refund.groupBy({ by: ['status'], _count: true, _sum: { amountMinor: true } }), db.invoice.count({ where: { status: 'OPEN' } }), db.payment.count({ where: { status: 'FAILED' } }), db.payment.count({ where: { status: 'SUCCEEDED', reconciledAt: null } }), db.webhookEvent.groupBy({ by: ['provider', 'status'], _count: true }), db.plan.findMany()]);
    return { mode: live() ? 'production' : 'sandbox', subscriptions: subs, received: paid, refunds, openInvoices: open, failedPayments: failed, unreconciled, webhooks: hooks, plans, providers: Object.values(PROVIDERS).map((p) => p.status()) };
  }
  @Get('admin/payments') @Perm('billing.read') @Does('Payments')
  async payments(@Query() q: Q) { const where = { ...(q.status ? { status: q.status } : {}), ...(q.unreconciled === 'true' ? { status: 'SUCCEEDED', reconciledAt: null } : {}) }; return { total: await this.core.db.payment.count({ where }), items: await this.core.db.payment.findMany({ where, orderBy: { createdAt: 'desc' }, ...strip(pageOf(q)), include: { refunds: true, invoice: { select: { number: true, planId: true, status: true, user: { select: { email: true } } } } } }) }; }
  @Get('admin/invoices/open') @Perm('billing.read') @Does('Unpaid invoices')
  openInvoices() { return this.core.db.invoice.findMany({ where: { status: 'OPEN' }, orderBy: { createdAt: 'desc' }, take: 200, include: { user: { select: { email: true, name: true } } } }); }
  @Patch('admin/plans/:id') @Perm('billing.manage') @Elevated() @Does('Set a plan’s price and availability', schemas.planPatch)
  async plan(@Param('id') id: string, @Body(new Zod(schemas.planPatch)) b: In<'planPatch'>, @Who() who: Actor) { if (!(PLAN_IDS as readonly string[]).includes(id) || (id as PlanId) === 'FREE') throw notFound('That plan'); if (b.active && !b.priceMinor) throw new AppError(400, 'INVALID_INPUT', 'Set a price before putting the plan on sale.'); const before = await this.core.db.plan.findUnique({ where: { id } }), p = await this.core.db.plan.update({ where: { id }, data: b }); await this.core.audit(who, 'plan.updated', id, { before, after: p }); return p; }
  @Post('admin/bank-transfers') @Perm('billing.manage') @Elevated() @Does('Record a bank transfer that has arrived', schemas.bankMatch)
  async bankMatch(@Body(new Zod(schemas.bankMatch)) b: In<'bankMatch'>, @Who() who: Actor) {
    const inv = await this.core.db.invoice.findUnique({ where: { number: b.invoiceNumber }, include: { payments: { where: { provider: 'BANK_TRANSFER', status: 'PENDING' } } } }); if (!inv) throw notFound('That invoice'); if (inv.status !== 'OPEN') throw new AppError(409, 'INVOICE_CLOSED', 'That invoice is not open.');
    if (inv.amountMinor !== b.amountMinor || inv.currency !== b.currency) throw new AppError(409, 'AMOUNT_MISMATCH', 'The amount or currency does not match the invoice.');
    if (await this.core.db.payment.findUnique({ where: { provider_providerRef: { provider: 'BANK_TRANSFER', providerRef: b.bankReference } } })) throw new AppError(409, 'ALREADY_RECORDED', 'That bank reference was already used.');
    const pay = inv.payments[0] ?? (await this.core.db.payment.create({ data: { invoiceId: inv.id, provider: 'BANK_TRANSFER', amountMinor: inv.amountMinor, currency: inv.currency, livemode: inv.livemode } })); await this.billing.settle(pay.id, { ref: b.bankReference, amountMinor: b.amountMinor, currency: b.currency, receipt: b.receivedAt, actor: who }); return { ok: true };
  }
  @Post('admin/payments/:id/reconcile') @Perm('billing.manage') @Does('Mark a payment as matched to the provider statement')
  async reconcile(@Param('id') id: string, @Who() who: Actor) { const r = await this.core.db.payment.updateMany({ where: { id, status: 'SUCCEEDED', reconciledAt: null }, data: { reconciledAt: new Date() } }); if (!r.count) throw new AppError(409, 'NOT_RECONCILABLE', 'Only successful, unmatched payments can be reconciled.'); await this.core.audit(who, 'payment.reconciled', id); return { ok: true }; }
  @Post('admin/payments/:id/refund') @Perm('billing.manage') @Elevated() @Does('Refund a payment', schemas.refund)
  async refund(@Param('id') id: string, @Body(new Zod(schemas.refund)) b: In<'refund'>, @Who() who: Actor) {
    // Reserving the amount under a row lock stops two refunds from exceeding the payment.
    const { p, r } = await this.core.db.$transaction(async (tx) => { await tx.$queryRaw`SELECT "id" FROM "Payment" WHERE "id" = ${id} FOR UPDATE`; const p = await tx.payment.findUnique({ where: { id }, include: { refunds: { where: { status: { not: 'FAILED' } } } } }); if (!p || p.status !== 'SUCCEEDED' || !p.providerRef) throw new AppError(409, 'NOT_REFUNDABLE', 'Only successful payments can be refunded.'); if (p.refunds.reduce((a, x) => a + x.amountMinor, 0) + b.amountMinor > p.amountMinor) throw new AppError(409, 'REFUND_TOO_LARGE', 'The refunds would be more than the payment.'); return { p, r: await tx.refund.create({ data: { paymentId: id, amountMinor: b.amountMinor, reason: b.reason, status: 'REQUESTED', actorId: who.id! } }) }; });
    try { const x = await PROVIDERS[p.provider as PaymentProviderId].refund!(p.providerRef!, b.amountMinor, p.currency, r.id); await this.core.db.refund.update({ where: { id: r.id }, data: { status: x.status, providerRef: x.ref } }); const full = p.refunds.reduce((a, y) => a + y.amountMinor, 0) + b.amountMinor === p.amountMinor; await this.core.db.invoice.update({ where: { id: p.invoiceId }, data: { status: full ? 'REFUNDED' : 'PARTIALLY_REFUNDED' } }); await this.core.audit(who, 'payment.refunded', id, { ...b, status: x.status }); return { status: x.status, message: x.status === 'MANUAL_ACTION' ? 'Recorded. This provider has no automatic refund here, so send the money yourself.' : 'The refund was sent to the provider.' }; }
    catch (e) { await this.core.db.refund.update({ where: { id: r.id }, data: { status: 'FAILED' } }); await this.core.audit(who, 'payment.refund_failed', id, b); throw e; }
  }
}
