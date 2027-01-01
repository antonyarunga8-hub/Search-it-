import { createHmac } from 'node:crypto';
import type { IntegrationStatus, PaymentProviderId, ReadinessState } from '@search-it/contracts';
import { AppError } from '../core.js';
import { safeEqual } from '../crypto.js';

export type Checkout = { kind: 'redirect'; url: string; ref: string } | { kind: 'prompt'; message: string; ref: string } | { kind: 'instructions'; lines: { label: string; value: string }[]; ref: null };
export interface CheckoutInput { paymentId: string; invoiceNumber: string; planName: string; amountMinor: number; currency: string; email: string; phone?: string; returnUrl: string; apiUrl: string }
export interface RefundResult { status: 'SUCCEEDED' | 'REQUESTED' | 'MANUAL_ACTION'; ref: string | null }
export interface PaymentProvider { id: PaymentProviderId; name: string; methods: string[]; env: string[]; status(): IntegrationStatus; checkout(i: CheckoutInput): Promise<Checkout>; refund?(ref: string, amountMinor: number, currency: string, key: string): Promise<RefundResult> }

const env = (k: string) => process.env[k] ?? '';
export const live = () => process.env.PAYMENTS_MODE === 'production';
type Http = typeof fetch;
/** Replaced in tests, so no test ever calls a payment company. */
export const net: { fetch: Http } = { fetch: (...a) => fetch(...a) };
async function call(name: string, url: string, init: RequestInit): Promise<any> {
  let r: Response; try { r = await net.fetch(url, { ...init, signal: AbortSignal.timeout(20_000) }); } catch { throw new AppError(502, 'PAYMENT_PROVIDER_DOWN', `${name} could not be reached. You have not been charged.`); }
  const body = await r.json().catch(() => null); if (!r.ok) throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', `${name} did not accept the request. You have not been charged.`, { providerStatus: r.status }); return body;
}
const status = (id: PaymentProviderId, name: string, requiredEnv: string[], problem?: string): IntegrationStatus => {
  const missing = requiredEnv.filter((k) => !env(k)); const state: ReadinessState = missing.length || problem ? 'NOT_CONFIGURED' : live() ? 'READY_PRODUCTION' : 'READY_SANDBOX';
  return { id: `payments.${id.toLowerCase()}`, name, category: 'Payments', state, detail: missing.length ? 'Merchant credentials have not been added.' : problem ?? (live() ? 'Taking real payments.' : 'Sandbox mode. No real money moves.'), requiredEnv };
};
/** Stripe charges some currencies in whole units. Amounts in this system are always minor units as Stripe defines them. */
const form = (o: Record<string, string | number>) => new URLSearchParams(Object.entries(o).map(([k, v]): [string, string] => [k, String(v)]));

export const stripe: PaymentProvider & { verify(raw: Buffer, header: string | undefined, now?: number): any; cancel(sub: string): Promise<void> } = {
  id: 'STRIPE', name: 'Card and Apple Pay (Stripe)', methods: ['Visa', 'Mastercard', 'Apple Pay'], env: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'],
  status() { const k = env('STRIPE_SECRET_KEY'), wrong = k && /_live_/.test(k) !== live(); return status('STRIPE', this.name, this.env, wrong ? 'The Stripe key does not match PAYMENTS_MODE.' : undefined); },
  async checkout(i) {
    const s = await call('Stripe', 'https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { authorization: `Bearer ${env('STRIPE_SECRET_KEY')}`, 'content-type': 'application/x-www-form-urlencoded', 'idempotency-key': i.paymentId }, body: form({ mode: 'subscription', client_reference_id: i.paymentId, customer_email: i.email, success_url: `${i.returnUrl}?paid=pending`, cancel_url: `${i.returnUrl}?cancelled=1`, 'line_items[0][quantity]': 1, 'line_items[0][price_data][currency]': i.currency.toLowerCase(), 'line_items[0][price_data][unit_amount]': i.amountMinor, 'line_items[0][price_data][recurring][interval]': 'month', 'line_items[0][price_data][product_data][name]': `Search-it ${i.planName}`, 'metadata[payment_id]': i.paymentId, 'subscription_data[metadata][payment_id]': i.paymentId }) });
    return { kind: 'redirect', url: s.url, ref: s.id };
  },
  async refund(ref, amountMinor, _c, key) {
    // Newer Stripe API versions link a payment to its invoice instead of putting it on the event.
    if (ref.startsWith('in_')) { const l = await call('Stripe', `https://api.stripe.com/v1/invoice_payments?invoice=${encodeURIComponent(ref)}`, { headers: { authorization: `Bearer ${env('STRIPE_SECRET_KEY')}` } }); ref = l.data?.[0]?.payment?.payment_intent ?? ref; }
    const r = await call('Stripe', 'https://api.stripe.com/v1/refunds', { method: 'POST', headers: { authorization: `Bearer ${env('STRIPE_SECRET_KEY')}`, 'content-type': 'application/x-www-form-urlencoded', 'idempotency-key': key }, body: form({ payment_intent: ref, amount: amountMinor }) }); return { status: r.status === 'succeeded' ? 'SUCCEEDED' : 'REQUESTED', ref: r.id }; },
  async cancel(sub) { await call('Stripe', `https://api.stripe.com/v1/subscriptions/${encodeURIComponent(sub)}`, { method: 'POST', headers: { authorization: `Bearer ${env('STRIPE_SECRET_KEY')}`, 'content-type': 'application/x-www-form-urlencoded' }, body: form({ cancel_at_period_end: 'true' }) }); },
  /** Checks Stripe's HMAC over the raw body and refuses events older than five minutes. */
  verify(raw, header, now = Date.now()) {
    const parts = (header ?? '').split(',').map((p) => p.split('=') as [string, string]), t = parts.find(([k]) => k === 't')?.[1], sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v), secret = env('STRIPE_WEBHOOK_SECRET');
    if (!secret || !t || !sigs.length || Math.abs(now / 1000 - Number(t)) > 300) return null;
    const want = createHmac('sha256', secret).update(`${t}.`).update(raw).digest('hex'); return sigs.some((s) => safeEqual(s, want)) ? JSON.parse(raw.toString('utf8')) : null;
  },
};

const mpesaHost = () => (live() ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke');
const mpesaToken = async () => (await call('M-Pesa', `${mpesaHost()}/oauth/v1/generate?grant_type=client_credentials`, { headers: { authorization: 'Basic ' + Buffer.from(`${env('MPESA_CONSUMER_KEY')}:${env('MPESA_CONSUMER_SECRET')}`).toString('base64') } })).access_token as string;
const mpesaAuth = () => { const ts = new Date(Date.now() + 3 * 3_600_000).toISOString().replace(/\D/g, '').slice(0, 14); return { BusinessShortCode: env('MPESA_SHORTCODE'), Timestamp: ts, Password: Buffer.from(env('MPESA_SHORTCODE') + env('MPESA_PASSKEY') + ts).toString('base64') }; };
export const mpesa: PaymentProvider & { confirm(checkoutId: string): Promise<'PAID' | 'FAILED' | 'PENDING'> } = {
  id: 'MPESA', name: 'M-Pesa', methods: ['M-Pesa'], env: ['MPESA_CONSUMER_KEY', 'MPESA_CONSUMER_SECRET', 'MPESA_SHORTCODE', 'MPESA_PASSKEY', 'MPESA_CALLBACK_SECRET'],
  status() { return status('MPESA', this.name, this.env, env('MPESA_CALLBACK_SECRET') && env('MPESA_CALLBACK_SECRET').length < 24 ? 'MPESA_CALLBACK_SECRET must be at least 24 characters.' : undefined); },
  async checkout(i) {
    if (i.currency !== 'KES') throw new AppError(409, 'CURRENCY_NOT_SUPPORTED', 'M-Pesa only accepts Kenyan shillings, and this plan is priced in another currency.');
    if (i.amountMinor % 100) throw new AppError(409, 'AMOUNT_NOT_SUPPORTED', 'M-Pesa only accepts whole shillings.');
    if (!i.phone) throw new AppError(400, 'PHONE_REQUIRED', 'Enter the M-Pesa phone number in the format 2547XXXXXXXX.');
    const r = await call('M-Pesa', `${mpesaHost()}/mpesa/stkpush/v1/processrequest`, { method: 'POST', headers: { authorization: `Bearer ${await mpesaToken()}`, 'content-type': 'application/json' }, body: JSON.stringify({ ...mpesaAuth(), TransactionType: 'CustomerPayBillOnline', Amount: i.amountMinor / 100, PartyA: i.phone, PartyB: env('MPESA_SHORTCODE'), PhoneNumber: i.phone, CallBackURL: `${i.apiUrl}/api/webhooks/mpesa/${env('MPESA_CALLBACK_SECRET')}`, AccountReference: i.invoiceNumber.slice(-12), TransactionDesc: 'Search-it' }) });
    if (r.ResponseCode !== '0') throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'M-Pesa did not accept the request. You have not been charged.');
    return { kind: 'prompt', message: 'Check your phone and enter your M-Pesa PIN to approve the payment.', ref: r.CheckoutRequestID };
  },
  /** M-Pesa callbacks are unsigned, so the result is always confirmed with Safaricom before money is recorded. */
  async confirm(id) { const r = await call('M-Pesa', `${mpesaHost()}/mpesa/stkpushquery/v1/query`, { method: 'POST', headers: { authorization: `Bearer ${await mpesaToken()}`, 'content-type': 'application/json' }, body: JSON.stringify({ ...mpesaAuth(), CheckoutRequestID: id }) }); return String(r.ResultCode) === '0' ? 'PAID' : r.ResultCode === undefined ? 'PENDING' : 'FAILED'; },
  async refund() { return { status: 'MANUAL_ACTION', ref: null }; },
};

const ppHost = () => (live() ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com');
const ppToken = async () => (await call('PayPal', `${ppHost()}/v1/oauth2/token`, { method: 'POST', headers: { authorization: 'Basic ' + Buffer.from(`${env('PAYPAL_CLIENT_ID')}:${env('PAYPAL_CLIENT_SECRET')}`).toString('base64'), 'content-type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' })).access_token as string;
const money = (minor: number, currency: string) => ({ currency_code: currency, value: (minor / 100).toFixed(2) });
export const toMinor = (value: string) => Math.round(Number(value) * 100);
export const paypal: PaymentProvider & { capture(order: string): Promise<{ captureId: string; paymentId: string; amountMinor: number; currency: string } | null>; verify(headers: Record<string, unknown>, event: unknown): Promise<boolean> } = {
  id: 'PAYPAL', name: 'PayPal', methods: ['PayPal'], env: ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'PAYPAL_WEBHOOK_ID'],
  status() { return status('PAYPAL', this.name, this.env); },
  async checkout(i) {
    if (!['USD', 'EUR', 'GBP', 'CAD', 'AUD'].includes(i.currency)) throw new AppError(409, 'CURRENCY_NOT_SUPPORTED', 'PayPal is not available for this plan’s currency.');
    const o = await call('PayPal', `${ppHost()}/v2/checkout/orders`, { method: 'POST', headers: { authorization: `Bearer ${await ppToken()}`, 'content-type': 'application/json', 'paypal-request-id': i.paymentId }, body: JSON.stringify({ intent: 'CAPTURE', purchase_units: [{ custom_id: i.paymentId, invoice_id: i.invoiceNumber, description: `Search-it ${i.planName}`, amount: money(i.amountMinor, i.currency) }], payment_source: { paypal: { experience_context: { return_url: `${i.returnUrl}?provider=paypal`, cancel_url: `${i.returnUrl}?cancelled=1`, user_action: 'PAY_NOW' } } } }) });
    const url = o.links?.find((l: any) => l.rel === 'payer-action' || l.rel === 'approve')?.href; if (!url) throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'PayPal did not return a payment page.'); return { kind: 'redirect', url, ref: o.id };
  },
  async capture(order) { const r = await call('PayPal', `${ppHost()}/v2/checkout/orders/${encodeURIComponent(order)}/capture`, { method: 'POST', headers: { authorization: `Bearer ${await ppToken()}`, 'content-type': 'application/json', 'paypal-request-id': `cap-${order}` }, body: '{}' }); const c = r.purchase_units?.[0]?.payments?.captures?.[0]; return c?.status === 'COMPLETED' ? { captureId: c.id, paymentId: c.custom_id, amountMinor: toMinor(c.amount.value), currency: c.amount.currency_code } : null; },
  async verify(h, event) { const r = await call('PayPal', `${ppHost()}/v1/notifications/verify-webhook-signature`, { method: 'POST', headers: { authorization: `Bearer ${await ppToken()}`, 'content-type': 'application/json' }, body: JSON.stringify({ auth_algo: h['paypal-auth-algo'], cert_url: h['paypal-cert-url'], transmission_id: h['paypal-transmission-id'], transmission_sig: h['paypal-transmission-sig'], transmission_time: h['paypal-transmission-time'], webhook_id: env('PAYPAL_WEBHOOK_ID'), webhook_event: event }) }); return r.verification_status === 'SUCCESS'; },
  async refund(ref, amountMinor, currency, key) { const r = await call('PayPal', `${ppHost()}/v2/payments/captures/${encodeURIComponent(ref)}/refund`, { method: 'POST', headers: { authorization: `Bearer ${await ppToken()}`, 'content-type': 'application/json', 'paypal-request-id': key }, body: JSON.stringify({ amount: money(amountMinor, currency) }) }); return { status: r.status === 'COMPLETED' ? 'SUCCEEDED' : 'REQUESTED', ref: r.id }; },
};
export const bank: PaymentProvider = {
  id: 'BANK_TRANSFER', name: 'Bank transfer', methods: ['Bank transfer'], env: ['BANK_ACCOUNT_NAME', 'BANK_NAME', 'BANK_ACCOUNT_NUMBER'],
  status() { const s = status('BANK_TRANSFER', this.name, this.env); return s.state === 'NOT_CONFIGURED' ? { ...s, detail: 'Bank details have not been added.' } : { ...s, detail: 'Finance staff match each transfer by hand.' }; },
  async checkout(i) { return { kind: 'instructions', ref: null, lines: [{ label: 'Account name', value: env('BANK_ACCOUNT_NAME') }, { label: 'Bank', value: env('BANK_NAME') }, { label: 'Account number', value: env('BANK_ACCOUNT_NUMBER') }, ...(env('BANK_SWIFT') ? [{ label: 'SWIFT', value: env('BANK_SWIFT') }] : []), { label: 'Reference (required)', value: i.invoiceNumber }] }; },
  async refund() { return { status: 'MANUAL_ACTION', ref: null }; },
};
export const payoneer: PaymentProvider = {
  id: 'PAYONEER', name: 'Payoneer', methods: ['Payoneer'], env: [],
  status: () => ({ id: 'payments.payoneer', name: 'Payoneer', category: 'Payments', state: 'UNAVAILABLE', detail: 'Payoneer Checkout needs an approved merchant account and private API documents. No integration has been built.', requiredEnv: [] }),
  async checkout() { throw new AppError(503, 'PROVIDER_UNAVAILABLE', 'Payoneer is not available.'); },
};
export const PROVIDERS: Record<PaymentProviderId, PaymentProvider> = { STRIPE: stripe, MPESA: mpesa, PAYPAL: paypal, BANK_TRANSFER: bank, PAYONEER: payoneer };
export const ready = (p: PaymentProvider) => ['READY_PRODUCTION', 'READY_SANDBOX'].includes(p.status().state);
