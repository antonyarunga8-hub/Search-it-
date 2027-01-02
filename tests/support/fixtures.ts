import type { EvidenceCheck, VerificationReport } from '@search-it/contracts';
import { DISCLAIMER } from '@search-it/contracts';
import { assess, normalizeDomain } from '@search-it/shared';
export const check = (id: string, dimension: EvidenceCheck['dimension'], over: Partial<EvidenceCheck> = {}): EvidenceCheck => ({ id, dimension, title: id, status: 'PASS', succeeded: true, summary: 'Fixture.', source: { name: 'fixture' }, checkedAt: new Date().toISOString(), durationMs: 1, confidence: 'HIGH', limitations: [], warnings: [], ...over });
export const healthy = () => [check('dns.records', 'technical'), check('tls.certificate', 'technical'), check('http.availability', 'technical'), check('reputation.fixture', 'reputation'), check('identity.lookalike', 'identity'), check('registration.record', 'registration')];
/** Isolated fixture. Used only with the disposable test database. */
export function report(domain: string, checks = healthy(), over: Partial<VerificationReport> = {}): VerificationReport {
  const a = assess(checks), now = new Date().toISOString(), n = normalizeDomain(domain);
  return { engineVersion: 'fixture', domain: n.hostname, unicodeDomain: n.unicode, registrableDomain: n.registrable, startedAt: now, completedAt: now, risk: a.risk, riskReasons: a.reasons, notVerified: a.notVerified, dimensions: a.dimensions, checks, metadata: { title: `Fixture ${n.hostname}` }, registration: {}, hosting: { addresses: [] }, disclaimer: DISCLAIMER, ...over };
}
