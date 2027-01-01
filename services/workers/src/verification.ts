import type { PrismaClient, Prisma } from '@search-it/database';
import type { EvidenceCheck, VerificationReport } from '@search-it/contracts';
import { runCheck, verifyDomain } from '@search-it/domain-intelligence';
import { normalizeDomain } from '@search-it/shared';

export type Trigger = 'SEARCH' | 'BULK' | 'MONITOR' | 'API';
/** Reports that staff have reviewed and confirmed count as evidence. Unreviewed ones never do. */
async function communityEvidence(db: PrismaClient, host: string): Promise<Promise<EvidenceCheck>[]> {
  const confirmed = await db.abuseReport.findMany({ where: { status: 'CONFIRMED', domain: { name: host } }, select: { reason: true } });
  if (!confirmed.length) return [];
  return [runCheck({ id: 'reputation.community', dimension: 'reputation', title: 'Confirmed user reports', source: { name: 'Search-it review team' }, confidence: 'MEDIUM' }, async () => ({ status: 'FAIL', summary: `${confirmed.length} report${confirmed.length > 1 ? 's' : ''} confirmed by our reviewers (${[...new Set(confirmed.map((c) => c.reason.toLowerCase()))].join(', ')}).` }))];
}
export async function runAndRecord(db: PrismaClient, input: string, o: { userId?: string | null; trigger: Trigger }): Promise<{ id: string; report: VerificationReport }> {
  const host = normalizeDomain(input).hostname;
  const report = await verifyDomain(host, await communityEvidence(db, host));
  const facts = { title: report.metadata.title ?? null, description: report.metadata.description ?? null, risk: report.risk, registrar: report.registration.registrar ?? null, registeredAt: report.registration.registeredAt ? new Date(report.registration.registeredAt) : null, country: report.hosting.country ?? null, lastCheckedAt: new Date(report.completedAt) };
  const domain = await db.domain.upsert({ where: { name: report.domain }, create: { name: report.domain, registrable: report.registrableDomain, suffix: report.registrableDomain.split('.').slice(1).join('.'), ...facts }, update: facts });
  const v = await db.verification.create({ data: { domainId: domain.id, userId: o.userId ?? null, trigger: o.trigger, risk: report.risk, engineVersion: report.engineVersion, report: report as unknown as Prisma.InputJsonValue, startedAt: new Date(report.startedAt), completedAt: new Date(report.completedAt) } });
  return { id: v.id, report };
}
