import type { Dimension, DimensionAssessment, EvidenceCheck, RiskLevel } from '@search-it/contracts';
import { DIMENSIONS } from '@search-it/contracts';

/**
 * Deterministic risk assessment. AI output is never an input here.
 *  - Any failed reputation or identity check makes the result HIGH_RISK.
 *  - Any other failure, or any warning, gives CAUTION.
 *  - Without a DNS answer, a reputation source and a successful visit, evidence is insufficient.
 */
export function assess(checks: EvidenceCheck[]): { risk: RiskLevel; reasons: string[]; notVerified: string[]; dimensions: DimensionAssessment[] } {
  const fails = checks.filter((c) => c.status === 'FAIL');
  const warns = checks.filter((c) => c.status === 'WARN');
  const reputationAnswered = checks.some((c) => c.dimension === 'reputation' && c.succeeded);
  const dnsAnswered = checks.some((c) => c.id === 'dns.records' && c.succeeded);
  // A site we could not open must never be presented as having no warnings.
  const siteInspected = ['tls.certificate', 'http.availability'].every((id) => checks.some((c) => c.id === id && c.succeeded));
  let risk: RiskLevel;
  if (fails.some((c) => c.dimension === 'reputation' || c.dimension === 'identity')) risk = 'HIGH_RISK';
  else if (!dnsAnswered || !reputationAnswered) risk = 'INSUFFICIENT_EVIDENCE';
  else if (fails.length || warns.length) risk = 'CAUTION';
  else if (!siteInspected) risk = 'INSUFFICIENT_EVIDENCE';
  else risk = 'NO_WARNINGS_FOUND';
  const reasons = [...fails, ...warns].map((c) => `${c.title}: ${c.summary}`);
  if (risk === 'INSUFFICIENT_EVIDENCE') reasons.unshift(!dnsAnswered ? 'DNS did not return a usable answer, so most checks could not run.' : !reputationAnswered ? 'No reputation source returned an answer.' : 'The website itself could not be inspected.');
  const notVerified = checks.filter((c) => !c.succeeded).map((c) => `${c.title}: ${c.summary}`);
  return { risk, reasons, notVerified, dimensions: DIMENSIONS.map((d) => summarise(d, checks.filter((c) => c.dimension === d))) };
}
function summarise(dimension: Dimension, checks: EvidenceCheck[]): DimensionAssessment {
  const ok = checks.filter((c) => c.succeeded).length, warnings = checks.filter((c) => c.status === 'WARN').length, failures = checks.filter((c) => c.status === 'FAIL').length;
  const headline = !ok ? 'Could not be checked' : failures ? `${failures} problem${failures > 1 ? 's' : ''} found` : warnings ? `${warnings} warning${warnings > 1 ? 's' : ''}` : 'No problems found';
  return { dimension, headline, checksRun: checks.length, checksSucceeded: ok, warnings, failures };
}
