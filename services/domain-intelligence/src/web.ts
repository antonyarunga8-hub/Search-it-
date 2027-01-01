import tls from 'node:tls';
import { parse as parseHtml } from 'node-html-parser';
import { parse as parseHost } from 'tldts';
import type { SiteMetadata } from '@search-it/contracts';
import { REFERENCE_BRANDS } from '@search-it/shared';
import { pinAddress, safeFetch, type SafeResponse } from './net-guard.js';
import { runCheck, type CheckResult } from './check.js';

export interface TlsFacts { authorized: boolean; error?: string; issuer?: string; subject?: string; validFrom?: string; validTo?: string; daysLeft?: number; protocol?: string | null; organization?: string; names: number }
export async function inspectTls(host: string): Promise<TlsFacts> {
  const address = await pinAddress(host);
  return new Promise((resolve, reject) => {
    const s = tls.connect({ host: address, port: 443, servername: host, rejectUnauthorized: false, timeout: 8000, ALPNProtocols: ['http/1.1'] }, () => {
      const c = s.getPeerCertificate();
      const one = (v: unknown) => (Array.isArray(v) ? v[0] : v) as string | undefined;
      const facts: TlsFacts = { authorized: s.authorized, ...(s.authorizationError ? { error: String((s.authorizationError as any).code ?? s.authorizationError) } : {}), issuer: one(c.issuer?.O) ?? one(c.issuer?.CN), subject: one(c.subject?.CN), organization: one(c.subject?.O), validFrom: c.valid_from ? new Date(c.valid_from).toISOString() : undefined, validTo: c.valid_to ? new Date(c.valid_to).toISOString() : undefined, daysLeft: c.valid_to ? Math.floor((Date.parse(c.valid_to) - Date.now()) / 86_400_000) : undefined, protocol: s.getProtocol(), names: c.subjectaltname?.split(',').length ?? 0 };
      s.destroy(); resolve(facts);
    });
    s.on('timeout', () => s.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })));
    s.on('error', reject);
  });
}
const TLS_ERRORS: Record<string, string> = { CERT_HAS_EXPIRED: 'The certificate has expired.', ERR_TLS_CERT_ALTNAME_INVALID: 'The certificate was issued for a different domain.', DEPTH_ZERO_SELF_SIGNED_CERT: 'The certificate is self-signed.', SELF_SIGNED_CERT_IN_CHAIN: 'The certificate chain is not publicly trusted.', UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'The certificate chain is incomplete.', CERT_NOT_YET_VALID: 'The certificate is not valid yet.' };

export interface PageFacts { response: SafeResponse | null; viaHttp: SafeResponse | null; error?: unknown; metadata: SiteMetadata; passwordField: boolean }
export async function collectPage(host: string): Promise<PageFacts> {
  const opts = { headers: { accept: 'text/html,application/xhtml+xml', 'accept-language': 'en' }, maxBytes: 1_500_000, timeoutMs: 12_000, maxRedirects: 6 };
  const [secure, plain] = await Promise.allSettled([safeFetch(`https://${host}/`, opts), safeFetch(`http://${host}/`, { ...opts, maxBytes: 200_000 })]);
  const response = secure.status === 'fulfilled' ? secure.value : plain.status === 'fulfilled' ? plain.value : null;
  const base = { response, viaHttp: plain.status === 'fulfilled' ? plain.value : null, ...(secure.status === 'rejected' ? { error: secure.reason } : {}) };
  if (!response) return { ...base, metadata: {}, passwordField: false };
  return { ...base, ...extractMetadata(response) };
}
export function extractMetadata(r: Pick<SafeResponse, 'url' | 'status' | 'body' | 'headers'>): { metadata: SiteMetadata; passwordField: boolean } {
  const metadata: SiteMetadata = { finalUrl: r.url, httpStatus: r.status };
  if (!/html/i.test(String(r.headers['content-type'] ?? 'text/html'))) return { metadata, passwordField: false };
  const root = parseHtml(r.body, { blockTextElements: { script: true, style: false } });
  const clean = (s?: string | null) => s?.replace(/\s+/g, ' ').trim().slice(0, 300) || undefined;
  const meta = (k: string) => clean(root.querySelector(`meta[name="${k}"]`)?.getAttribute('content') ?? root.querySelector(`meta[property="${k}"]`)?.getAttribute('content'));
  const orgs = new Set<string>();
  const walk = (n: any, depth = 0): void => {
    if (!n || typeof n !== 'object' || depth > 6) return;
    if (Array.isArray(n)) { n.slice(0, 50).forEach((x) => walk(x, depth + 1)); return; }
    if (/Organization|Corporation|LocalBusiness|Store/.test(String(n['@type'] ?? '')) && typeof n.name === 'string') orgs.add(n.name.slice(0, 120));
    walk(n['@graph'], depth + 1); walk(n.publisher, depth + 1);
  };
  for (const s of root.querySelectorAll('script[type="application/ld+json"]').slice(0, 10)) { try { walk(JSON.parse(s.textContent)); } catch { /* invalid JSON-LD is common */ } }
  const set = <K extends keyof SiteMetadata>(k: K, v: SiteMetadata[K]) => { if (v !== undefined) metadata[k] = v; };
  set('title', clean(root.querySelector('title')?.textContent)); set('description', meta('description') ?? meta('og:description')); set('siteName', meta('og:site_name')); set('language', clean(root.querySelector('html')?.getAttribute('lang')));
  if (orgs.size) metadata.organizationNames = [...orgs].slice(0, 5);
  return { metadata, passwordField: !!root.querySelector('input[type="password"]') };
}
export function claimedBrand(registrable: string, m: SiteMetadata): { name: string; domains: string[] } | null {
  const texts = [m.siteName, ...(m.organizationNames ?? [])].filter(Boolean).map((t) => t!.toLowerCase().trim());
  const title = (m.title ?? '').toLowerCase();
  return REFERENCE_BRANDS.find((b) => { const n = b.name.toLowerCase(); return n.length > 3 && !b.domains.includes(registrable) && (texts.includes(n) || title === n || title.startsWith(n + ' ') && /log ?in|sign ?in|verify|account|secure/.test(title)); }) ?? null;
}
const SITE = { name: 'Direct connection to the website' };
export const webChecks = (host: string, registrable: string, p: PageFacts, finalDomain = registrable) => [
  runCheck({ id: 'tls.certificate', dimension: 'technical', title: 'Encryption certificate', source: { name: 'Direct TLS connection' }, confidence: 'HIGH', limitations: ['A valid certificate means the connection is encrypted. It does not mean the site is honest.'] }, async () => {
    // Some servers drop a connection under load; one retry separates that from a real refusal.
    const f = await inspectTls(host).catch(() => new Promise((r) => setTimeout(r, 700)).then(() => inspectTls(host))), data = { ...f };
    if (!f.authorized) return { status: 'FAIL', summary: TLS_ERRORS[f.error ?? ''] ?? 'The certificate is not trusted.', data };
    if ((f.daysLeft ?? 99) < 7) return { status: 'WARN', summary: `Valid, but expires in ${f.daysLeft} days.`, data };
    return { status: 'PASS', summary: `Valid certificate from ${f.issuer ?? 'a trusted authority'}, ${f.daysLeft} days left.`, data };
  }),
  runCheck({ id: 'http.availability', dimension: 'technical', title: 'Website availability', source: SITE, confidence: 'HIGH', limitations: ['Tested once from one location.'] }, async (): Promise<CheckResult> => {
    if (!p.response && /CERT|ALTNAME|SELF_SIGNED|UNABLE_TO/.test(String((p.error as NodeJS.ErrnoException)?.code))) return { status: 'FAIL', summary: 'The website answers, but browsers will show a security warning because its certificate is not trusted.' };
    if (!p.response) throw p.error;
    const s = p.response.status, data = { status: s, finalUrl: p.response.url };
    if (s < 400) return { status: 'PASS', summary: `The website answered (HTTP ${s}).`, data };
    if ([401, 403, 429].includes(s)) return { status: 'INFO', summary: `The website answered but refused our automated visit (HTTP ${s}), so page content could not be inspected.`, data };
    return { status: 'WARN', summary: `The website returned an error (HTTP ${s}).`, data };
  }),
  runCheck({ id: 'http.https', dimension: 'technical', title: 'HTTPS enforcement', source: SITE, confidence: 'HIGH' }, async () => {
    if (!p.viaHttp) return { status: 'INFO', summary: 'The unencrypted address did not answer.' };
    const secure = p.viaHttp.url.startsWith('https:');
    const hsts = p.response?.headers['strict-transport-security'];
    return secure ? { status: 'PASS', summary: `Visitors are moved to HTTPS${hsts ? ', and HSTS is on' : ''}.`, data: { hsts: hsts ?? null } } : { status: 'WARN', summary: 'The website can be used without encryption.', data: { finalUrl: p.viaHttp.url } };
  }),
  runCheck({ id: 'http.redirects', dimension: 'technical', title: 'Redirects', source: SITE, confidence: 'HIGH', limitations: ['Redirects made by scripts inside the page are not followed.'] }, async () => {
    if (!p.response) return { status: 'UNAVAILABLE', summary: 'The website did not answer.' };
    const hops = p.response.hops, hosts = [...new Set(hops.map((h) => parseHost(h.url).domain ?? ''))];
    const data = { hops };
    if (hosts.length > 2) return { status: 'WARN', summary: `Passes through ${hosts.length} different domains: ${hosts.join(' → ')}.`, data };
    if (hosts.at(-1) !== registrable) return { status: 'WARN', summary: `Sends visitors to a different domain, ${hosts.at(-1)}.`, data };
    return { status: 'PASS', summary: hops.length === 1 ? 'No redirects.' : `${hops.length - 1} redirect${hops.length > 2 ? 's' : ''}, all on the same domain.`, data };
  }),
  runCheck({ id: 'identity.metadata', dimension: 'identity', title: 'How the site describes itself', source: SITE, confidence: 'LOW', limitations: ['The site wrote this about itself. Search-it has not confirmed it.'] }, async () => {
    const m = p.metadata;
    if (!p.response || p.response.status >= 400) return { status: 'UNAVAILABLE', summary: 'The page content could not be read.' };
    const brand = claimedBrand(finalDomain, m), data = { ...m, passwordField: p.passwordField };
    if (brand) return { status: 'WARN', summary: `The page presents itself as ${brand.name}, whose known domain is ${brand.domains[0]}.`, data };
    const name = m.organizationNames?.[0] ?? m.siteName ?? m.title;
    return name ? { status: 'INFO', summary: `Calls itself “${name}”.`, data } : { status: 'INFO', summary: 'The page does not state a name.', data };
  }),
];
