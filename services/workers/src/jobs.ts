import type { PrismaClient, Prisma } from '@search-it/database';
import { appendAudit, getSettings, verifyAuditChain } from '@search-it/database';
import type { VerificationReport } from '@search-it/contracts';
import { checkOwnership, diffReports, reputationStatus, resolveAddresses, safeFetch } from '@search-it/domain-intelligence';
import { runAndRecord } from './verification.js';
import { mailConfigured, sendMail } from './mail.js';
import type { JobName } from './queue.js';

const DAY = 86_400_000;
const system = { actor: 'system', actorId: null };
export async function notify(db: PrismaClient, userId: string, n: { title: string; body: string; href?: string; email?: boolean }) {
  await db.notification.create({ data: { userId, title: n.title, body: n.body, href: n.href ?? null } });
  if (!n.email || !mailConfigured()) return;
  const u = await db.user.findUnique({ where: { id: userId }, select: { email: true, emailAlerts: true, emailVerifiedAt: true } });
  if (u?.emailAlerts && u.emailVerifiedAt) await sendMail(u.email, n.title, `${n.body}\n\n${n.href ? (process.env.APP_URL ?? '') + n.href : ''}`).catch(() => false);
}

export async function runMonitors(db: PrismaClient, run: typeof runAndRecord = runAndRecord): Promise<{ checked: number; alerts: number; failed: number }> {
  const due = await db.monitor.findMany({ where: { active: true, nextRunAt: { lte: new Date() }, user: { disabledAt: null } }, include: { domain: true }, orderBy: { nextRunAt: 'asc' }, take: 40 });
  let alerts = 0, failed = 0;
  for (const m of due) {
    const next = new Date(Date.now() + m.intervalHours * 3_600_000);
    // Claiming the row first stops two workers from running the same monitor.
    const claimed = await db.monitor.updateMany({ where: { id: m.id, nextRunAt: m.nextRunAt }, data: { nextRunAt: next } });
    if (!claimed.count) continue;
    try {
      const prev = await db.verification.findFirst({ where: { domainId: m.domainId, trigger: 'MONITOR', userId: m.userId }, orderBy: { completedAt: 'desc' } })
        ?? await db.verification.findFirst({ where: { domainId: m.domainId }, orderBy: { completedAt: 'desc' } });
      const { report } = await run(db, m.domain.name, { userId: m.userId, trigger: 'MONITOR' });
      await db.monitor.update({ where: { id: m.id }, data: { lastRunAt: new Date(), lastError: null } });
      const changes = prev ? diffReports(prev.report as unknown as VerificationReport, report) : [];
      for (const c of changes) await db.alert.create({ data: { monitorId: m.id, severity: c.severity, kind: c.kind, message: c.message, before: (c.before ?? null) as Prisma.InputJsonValue, after: (c.after ?? null) as Prisma.InputJsonValue } });
      alerts += changes.length;
      if (changes.length) await notify(db, m.userId, { title: `${m.domain.name}: ${changes.length} change${changes.length > 1 ? 's' : ''} found`, body: changes.map((c) => c.message).join(' '), href: '/app/alerts', email: changes.some((c) => c.severity !== 'LOW') });
    } catch {
      failed++;
      await db.monitor.update({ where: { id: m.id }, data: { lastError: 'The last check could not finish. It will run again automatically.', nextRunAt: new Date(Date.now() + 30 * 60_000) } });
    }
  }
  return { checked: due.length, alerts, failed };
}
export async function publishScheduled(db: PrismaClient) {
  const due = await db.content.findMany({ where: { status: 'SCHEDULED', publishAt: { lte: new Date() }, approvedBy: { not: null } }, select: { id: true, version: true } });
  for (const c of due) await db.content.update({ where: { id: c.id }, data: { status: 'PUBLISHED', publishedAt: new Date(), publishedVersion: c.version } });
  return { published: due.length };
}
export async function remindFollowUps(db: PrismaClient) {
  const due = await db.followUp.findMany({ where: { doneAt: null, remindedAt: null, dueAt: { lte: new Date() } }, include: { contact: { select: { name: true } } }, take: 200 });
  for (const f of due) { await notify(db, f.ownerId, { title: `Follow up with ${f.contact.name}`, body: f.title, href: '/admin/crm' }); await db.followUp.update({ where: { id: f.id }, data: { remindedAt: new Date() } }); }
  return { reminded: due.length };
}
/**
 * Stripe renews its own subscriptions. Every other provider is pay-per-period, so this creates the next
 * invoice a week ahead and asks the customer to pay it. Nothing is charged here.
 */
export async function runBilling(db: PrismaClient, auditKey: string) {
  const now = Date.now(); let invoiced = 0, pastDue = 0, expired = 0;
  const subs = await db.subscription.findMany({ where: { status: { in: ['ACTIVE', 'PAST_DUE'] }, planId: { not: 'FREE' }, currentPeriodEnd: { lte: new Date(now + 7 * DAY) } } });
  for (const s of subs) {
    const end = s.currentPeriodEnd.getTime();
    if (s.cancelAtPeriodEnd) { if (end <= now) { await db.subscription.update({ where: { id: s.id }, data: { status: 'CANCELLED' } }); await appendAudit(db, auditKey, { ...system, action: 'subscription.cancelled', target: s.id }); expired++; } continue; }
    const grace = s.provider === 'STRIPE' ? 14 : 7;
    if (end + grace * DAY <= now) { await db.subscription.update({ where: { id: s.id }, data: { status: 'EXPIRED' } }); await appendAudit(db, auditKey, { ...system, action: 'subscription.expired', target: s.id }); await notify(db, s.userId, { title: 'Your plan has ended', body: 'No payment was received, so your account is on the Free plan. Nothing was deleted.', href: '/app/billing', email: true }); expired++; continue; }
    if (end <= now && s.status === 'ACTIVE') { await db.subscription.update({ where: { id: s.id }, data: { status: 'PAST_DUE' } }); pastDue++; }
    if (s.provider === 'STRIPE' || (s.renewalNoticeAt && s.renewalNoticeAt >= s.currentPeriodStart)) continue;
    const plan = await db.plan.findUnique({ where: { id: s.planId } });
    if (!plan?.active || !plan.priceMinor) continue;
    const invoice = await db.invoice.create({ data: { number: await nextInvoiceNumber(db), userId: s.userId, planId: s.planId, amountMinor: plan.priceMinor, currency: plan.currency, livemode: process.env.PAYMENTS_MODE === 'production', dueAt: s.currentPeriodEnd } });
    await db.subscription.update({ where: { id: s.id }, data: { renewalNoticeAt: new Date() } });
    await notify(db, s.userId, { title: 'Your renewal invoice is ready', body: `Invoice ${invoice.number} is due on ${s.currentPeriodEnd.toISOString().slice(0, 10)}.`, href: '/app/billing', email: true }); invoiced++;
  }
  return { invoiced, pastDue, expired };
}
export async function nextInvoiceNumber(db: Pick<PrismaClient, '$queryRaw'>): Promise<string> {
  const [row] = await db.$queryRaw<{ n: bigint }[]>`INSERT INTO "RateBucket" ("key", "count", "expiresAt") VALUES ('seq:invoice', 1, '9999-01-01') ON CONFLICT ("key") DO UPDATE SET "count" = "RateBucket"."count" + 1 RETURNING "count"::bigint AS n`;
  return `SI-${new Date().getUTCFullYear()}-${String(row!.n).padStart(6, '0')}`;
}
export async function recheckClaims(db: PrismaClient, check = checkOwnership) {
  const claims = await db.domainClaim.findMany({ where: { verifiedAt: { not: null } }, include: { domain: true } }); let lapsed = 0;
  for (const c of claims) {
    const r = await check(c.domain.registrable, c.token);
    // One missed lookup may be a DNS fault. Ownership lapses after seven days without the record.
    if (r.ok) { await db.domainClaim.update({ where: { id: c.id }, data: { lastCheckedAt: new Date(), lastResult: r.detail } }); continue; }
    await db.domainClaim.update({ where: { id: c.id }, data: { lastResult: r.detail } });
    if ((c.lastCheckedAt?.getTime() ?? 0) > Date.now() - 7 * DAY) continue;
    await db.domainClaim.update({ where: { id: c.id }, data: { verifiedAt: null } });
    await db.domain.update({ where: { id: c.domainId }, data: { ownerVerifiedAt: null, listed: false, listingStatus: 'NONE' } });
    await notify(db, c.userId, { title: `Ownership of ${c.domain.name} has lapsed`, body: 'The DNS record could not be found for seven days.', href: '/app/domains', email: true }); lapsed++;
  }
  return { checked: claims.length, lapsed };
}
export async function checkAudit(db: PrismaClient, auditKey: string) {
  const r = await verifyAuditChain(db, auditKey);
  if (!r.valid) await db.securityEvent.create({ data: { kind: 'AUDIT_CHAIN_BROKEN', severity: 'CRITICAL', message: `The audit log does not verify from entry ${r.brokenAt}.` } });
  return r;
}
export async function applyRetention(db: PrismaClient, auditKey: string) {
  const { retention: r } = await getSettings(db), ago = (d: number) => new Date(Date.now() - d * DAY), now = new Date();
  const [v, s, n, ses, tok, rate] = await db.$transaction([
    db.verification.deleteMany({ where: { completedAt: { lt: ago(r.verificationDays) } } }), db.securityEvent.deleteMany({ where: { createdAt: { lt: ago(r.securityEventDays) } } }),
    db.notification.deleteMany({ where: { createdAt: { lt: ago(r.notificationDays) } } }), db.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.authToken.deleteMany({ where: { expiresAt: { lt: now } } }), db.rateBucket.deleteMany({ where: { expiresAt: { lt: now } } }),
  ]);
  const removed = { verifications: v.count, securityEvents: s.count, notifications: n.count, sessions: ses.count, tokens: tok.count, rateBuckets: rate.count };
  await appendAudit(db, auditKey, { ...system, action: 'retention.applied', detail: removed });
  return removed;
}
/** Real reachability checks for keyless services. Keyed services are reported by configuration, not guessed. */
export async function probeIntegrations(db: PrismaClient) {
  const probes: [string, () => Promise<string>][] = [
    ['dns', async () => { const a = await resolveAddresses('iana.org'); if (!a.length) throw new Error(); return 'DNS lookups work.'; }],
    ['rdap', async () => { const r = await safeFetch('https://data.iana.org/rdap/dns.json', { maxBytes: 2_000_000 }); if (r.status !== 200) throw new Error(); return 'The IANA registry list is reachable.'; }],
    ['reputation.cloudflare', async () => { const r = await safeFetch('https://security.cloudflare-dns.com/dns-query?name=iana.org&type=A', { headers: { accept: 'application/dns-json' } }); if (r.status !== 200) throw new Error(); return 'Cloudflare security DNS answers.'; }],
  ];
  const out: Record<string, boolean> = {};
  for (const [id, fn] of probes) {
    const t = Date.now(); let ok = true, detail: string;
    try { detail = await fn(); } catch { ok = false; detail = 'The service did not answer.'; }
    const row = { ok, detail, latencyMs: Date.now() - t, checkedAt: new Date() }; out[id] = ok;
    await db.integrationProbe.upsert({ where: { id }, create: { id, ...row }, update: row });
  }
  return { ...out, configuredReputationSources: reputationStatus().filter((s) => s.state !== 'NOT_CONFIGURED').length };
}
export async function runJob(db: PrismaClient, name: JobName, auditKey: string): Promise<unknown> {
  switch (name) {
    case 'MONITORS': return runMonitors(db);
    case 'PUBLISH': return publishScheduled(db);
    case 'FOLLOW_UPS': return remindFollowUps(db);
    case 'BILLING': return runBilling(db, auditKey);
    case 'CLAIMS': return recheckClaims(db);
    case 'AUDIT_CHECK': return checkAudit(db, auditKey);
    case 'RETENTION': return applyRetention(db, auditKey);
    case 'PROBES': return probeIntegrations(db);
  }
}
