import { DISCLAIMER, type EvidenceCheck, type VerificationReport } from '@search-it/contracts';
import { assess, findLookalikes, hasMixedScript, normalizeDomain, tryNormalize } from '@search-it/shared';
import { collectDns, dnsChecks, lookupNetwork } from './dns.js';
import { createResolver, isPublicAddress } from './net-guard.js';
import { rdapChecks } from './rdap.js';
import { collectPage, claimedBrand, webChecks } from './web.js';
import { reputationChecks } from './reputation.js';
import { runCheck } from './check.js';

export const ENGINE_VERSION = '1.0.0';

/** Runs every check against live sources. `extra` lets the platform add evidence it holds, such as confirmed abuse reports. */
export async function verifyDomain(input: string, extra: Promise<EvidenceCheck>[] = []): Promise<VerificationReport> {
  const n = normalizeDomain(input), startedAt = new Date().toISOString();
  const dns = await collectDns(n.hostname, n.registrable);
  const addresses = [...dns.a, ...dns.aaaa];
  const reachable = addresses.length > 0 && addresses.every(isPublicAddress);
  let hosting: VerificationReport['hosting'] = { addresses };
  const [rdap, page] = await Promise.all([
    rdapChecks(n.registrable),
    reachable ? collectPage(n.hostname) : Promise.resolve({ response: null, viaHttp: null, error: new Error('The host name did not resolve to an address.'), metadata: {}, passwordField: false }),
  ]);
  const lookalikes = findLookalikes(n.hostname), mixed = hasMixedScript(n.unicode), finalDomain = tryNormalize(page.response?.url ?? '')?.registrable ?? n.registrable, brand = claimedBrand(finalDomain, page.metadata);
  const checks = await Promise.all([
    ...rdap.checks, ...dnsChecks(n.hostname, dns),
    runCheck({ id: 'hosting.network', dimension: 'technical', title: 'Hosting network', source: { name: 'Team Cymru IP to ASN mapping', url: 'https://www.team-cymru.com/ip-asn-mapping' }, confidence: 'MEDIUM', limitations: ['Sites behind a content delivery network show the network’s location, not the company’s.'] }, async () => {
      const ip = dns.a.find(isPublicAddress);
      const net = ip ? await lookupNetwork(ip) : null;
      if (!net) return { status: 'UNAVAILABLE', summary: 'No public IPv4 address to look up.' };
      hosting = { addresses, ...net };
      return { status: 'INFO', summary: [net.network, net.asn, net.country].filter(Boolean).join(' · '), data: { ...net } };
    }),
    ...(reachable ? webChecks(n.hostname, n.registrable, page, finalDomain) : []),
    runCheck({ id: 'identity.lookalike', dimension: 'identity', title: 'Look-alike names', source: { name: 'Search-it name comparison' }, confidence: 'MEDIUM', limitations: ['Compared with a limited list of well-known brands. Imitations of other organisations are not detected.'] }, async () => {
      const top = lookalikes[0], data = { matches: lookalikes, mixedScript: mixed };
      const young = (rdap.registration?.ageDays ?? 9999) < 90;
      // Brands often buy misspellings of their own name and forward them to the real site.
      if (top && finalDomain === top.officialDomain) return { status: 'WARN', summary: `${top.explanation} It currently forwards to ${top.officialDomain}, so the brand may own it. Use ${top.officialDomain} directly to be sure.`, data };
      if (mixed || top?.technique === 'HOMOGLYPH') return { status: 'FAIL', summary: top?.explanation ?? 'The name mixes alphabets, a common way to imitate other sites.', data };
      // A similar name alone can be innocent. It becomes strong evidence when other signals agree.
      if (top?.severity === 'HIGH' && (young || brand || page.passwordField)) return { status: 'FAIL', summary: `${top.explanation} ${young ? 'It is also newly registered.' : brand ? 'The page also presents itself as that brand.' : 'The page also asks for a password.'}`, data };
      if (top && top.severity !== 'LOW') return { status: 'WARN', summary: top.explanation, data };
      if (top) return { status: 'INFO', summary: top.explanation, data };
      return { status: 'PASS', summary: 'Does not closely resemble a brand on our reference list.', data };
    }),
    ...reputationChecks(n.hostname, dns.exists === true), ...extra,
  ]);
  const a = assess(checks), r = rdap.registration;
  return { engineVersion: ENGINE_VERSION, domain: n.hostname, unicodeDomain: n.unicode, registrableDomain: n.registrable, startedAt, completedAt: new Date().toISOString(), risk: a.risk, riskReasons: a.reasons, notVerified: [...a.notVerified, 'Who operates the website: no check here confirms the legal identity of the owner.'], dimensions: a.dimensions, checks, metadata: page.metadata, registration: r ? { ...(r.registrar ? { registrar: r.registrar } : {}), ...(r.registeredAt ? { registeredAt: r.registeredAt, ageDays: r.ageDays! } : {}), ...(r.expiresAt ? { expiresAt: r.expiresAt } : {}) } : {}, hosting, disclaimer: DISCLAIMER };
}

export const CLAIM_PREFIX = 'search-it-verification=';
/** Ownership proof: the token must appear in a TXT record that only the domain's controller can publish. */
export async function checkOwnership(domain: string, token: string, resolveTxt = (h: string) => createResolver().resolveTxt(h)): Promise<{ ok: boolean; detail: string }> {
  for (const host of [`_search-it.${domain}`, domain]) {
    try { if ((await resolveTxt(host)).some((t) => t.join('').trim() === CLAIM_PREFIX + token)) return { ok: true, detail: `Found the matching record at ${host}.` }; } catch { /* try the next name */ }
  }
  return { ok: false, detail: `No matching TXT record was found at _search-it.${domain} or ${domain}.` };
}

export interface ReportChange { kind: string; severity: 'LOW' | 'MEDIUM' | 'HIGH'; message: string; before: unknown; after: unknown }
/** Compares two reports and returns changes worth telling the owner about. Failed lookups are never treated as changes. */
export function diffReports(prev: VerificationReport, next: VerificationReport): ReportChange[] {
  const out: ReportChange[] = [];
  const get = (r: VerificationReport, id: string) => r.checks.find((c) => c.id === id && c.succeeded);
  const order = { INSUFFICIENT_EVIDENCE: -1, NO_WARNINGS_FOUND: 0, CAUTION: 1, HIGH_RISK: 2 };
  if (prev.risk !== next.risk && order[next.risk] >= 0 && order[prev.risk] >= 0) out.push({ kind: 'RISK', severity: next.risk === 'HIGH_RISK' ? 'HIGH' : order[next.risk] > order[prev.risk] ? 'MEDIUM' : 'LOW', message: `The risk result changed from ${prev.risk.toLowerCase().replaceAll('_', ' ')} to ${next.risk.toLowerCase().replaceAll('_', ' ')}.`, before: prev.risk, after: next.risk });
  const compare = (id: string, pick: (d: any) => unknown, kind: string, severity: ReportChange['severity'], msg: string) => {
    const a = get(prev, id), b = get(next, id); if (!a?.data || !b?.data) return;
    const x = pick(a.data), y = pick(b.data);
    if (x != null && y != null && JSON.stringify(x) !== JSON.stringify(y)) out.push({ kind, severity, message: msg, before: x, after: y });
  };
  compare('dns.nameservers', (d) => d.nameservers, 'NAMESERVERS', 'HIGH', 'The domain’s name servers changed.');
  compare('rdap.registration', (d) => d.registrar, 'REGISTRAR', 'HIGH', 'The domain moved to a different registrar.');
  compare('tls.certificate', (d) => d.issuer, 'CERTIFICATE', 'MEDIUM', 'The certificate now comes from a different authority.');
  compare('hosting.network', (d) => d.asn, 'HOSTING', 'MEDIUM', 'The website moved to a different hosting network.');
  compare('identity.metadata', (d) => d.title, 'TITLE', 'LOW', 'The home page title changed.');
  for (const c of next.checks) {
    const before = prev.checks.find((p) => p.id === c.id);
    if (c.status === 'FAIL' && before?.succeeded && before.status !== 'FAIL') out.push({ kind: 'CHECK_FAILED', severity: 'HIGH', message: `${c.title}: ${c.summary}`, before: before.status, after: 'FAIL' });
  }
  const up = (r: VerificationReport) => r.checks.find((c) => c.id === 'http.availability');
  if (up(prev)?.status === 'PASS' && up(next) && !['PASS', 'INFO'].includes(up(next)!.status)) out.push({ kind: 'DOWN', severity: 'HIGH', message: `The website stopped answering normally. ${up(next)!.summary}`, before: 'PASS', after: up(next)!.status });
  return out;
}
