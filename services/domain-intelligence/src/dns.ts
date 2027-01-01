import { createResolver, isPublicAddress, nat64Target } from './net-guard.js';
import { runCheck } from './check.js';

const DNS = { name: 'Live DNS lookup' };
export interface DnsFacts { a: string[]; aaaa: string[]; ns: string[]; mx: { exchange: string; priority: number }[]; txt: string[]; caa: string[]; dmarc: string[]; exists: boolean | null }

export async function collectDns(host: string, registrable: string): Promise<DnsFacts> {
  const r = createResolver();
  const codes: string[] = [];
  const q = async <T>(p: Promise<T>, empty: T): Promise<T> => { try { return await p; } catch (e) { codes.push((e as NodeJS.ErrnoException).code ?? ''); return empty; } };
  const [a, aaaa, ns, mx, txt, caa, dmarc] = await Promise.all([
    q(r.resolve4(host), []), q(r.resolve6(host), []), q(r.resolveNs(registrable), []), q(r.resolveMx(registrable), []),
    q(r.resolveTxt(registrable), []), q(r.resolveCaa(registrable), []), q(r.resolveTxt('_dmarc.' + registrable), []),
  ]);
  const any = a.length + aaaa.length + ns.length + mx.length + txt.length > 0;
  // NXDOMAIN is an answer ("no such name"); a timeout is not.
  const exists = any ? true : codes.slice(0, 2).every((c) => c === 'ENOTFOUND' || c === 'ENODATA') ? false : null;
  // Addresses synthesised by the local network are not the owner's records.
  return { a, aaaa: aaaa.filter((x) => !nat64Target(x)), ns: ns.map((x) => x.toLowerCase()).sort(), mx, txt: txt.map((t) => t.join('')), caa: caa.map((c) => String((c as any).issue ?? (c as any).issuewild ?? '')).filter(Boolean), dmarc: dmarc.map((t) => t.join('')), exists };
}
export const dnsChecks = (host: string, f: DnsFacts) => [
  runCheck({ id: 'dns.records', dimension: 'technical', title: 'DNS records', source: DNS, confidence: 'HIGH', limitations: ['DNS answers can differ by location and change at any time.'] }, async () => {
    if (f.exists === null) return { status: 'ERROR', summary: 'DNS servers did not answer in time.' };
    if (!f.exists) return { status: 'FAIL', summary: 'This name does not exist in DNS.', data: { exists: false } };
    const addrs = [...f.a, ...f.aaaa], priv = addrs.filter((x) => !isPublicAddress(x));
    const data = { a: f.a, aaaa: f.aaaa, mx: f.mx, caa: f.caa };
    if (!addrs.length) return { status: 'WARN', summary: 'The domain exists but has no website address.', data };
    if (priv.length) return { status: 'WARN', summary: 'The name points to a private or reserved network address, so the website was not contacted.', data };
    return { status: 'PASS', summary: `Resolves to ${addrs.length} public address${addrs.length > 1 ? 'es' : ''}.`, data };
  }),
  runCheck({ id: 'dns.nameservers', dimension: 'technical', title: 'Name servers', source: DNS, confidence: 'HIGH' }, async () => {
    if (!f.ns.length) return { status: f.exists ? 'WARN' : 'UNAVAILABLE', summary: 'No name servers were returned.' };
    return { status: 'INFO', summary: f.ns.slice(0, 4).join(', '), data: { nameservers: f.ns } };
  }),
  runCheck({ id: 'dns.email', dimension: 'technical', title: 'Email spoofing protection', source: DNS, confidence: 'HIGH', limitations: ['Shows whether the owner published email rules, not whether any email is genuine.'] }, async () => {
    if (!f.exists) return { status: 'UNAVAILABLE', summary: 'DNS returned no records to inspect.' };
    const spf = f.txt.find((t) => /^v=spf1/i.test(t)), dmarc = f.dmarc.find((t) => /^v=DMARC1/i.test(t));
    const policy = /\bp=(\w+)/i.exec(dmarc ?? '')?.[1]?.toLowerCase();
    const data = { spf: spf ?? null, dmarc: dmarc ?? null, policy: policy ?? null };
    if (spf && policy && policy !== 'none') return { status: 'PASS', summary: `SPF and DMARC (${policy}) are published.`, data };
    return { status: 'INFO', summary: !spf && !dmarc ? 'No SPF or DMARC record, so others can more easily forge email from this domain.' : !dmarc ? 'SPF is published but DMARC is missing.' : 'DMARC does not ask receivers to reject forged email.', data };
  }),
];
/** Team Cymru publishes IP to network mappings over DNS. */
export async function lookupNetwork(ip: string): Promise<{ asn?: string; network?: string; country?: string } | null> {
  if (ip.includes(':')) return null;
  const r = createResolver();
  const origin = (await r.resolveTxt(ip.split('.').reverse().join('.') + '.origin.asn.cymru.com'))[0]?.join('');
  if (!origin) return null;
  const [asns, , cc] = origin.split('|').map((s) => s.trim());
  const asn = asns?.split(' ')[0];
  const name = asn ? (await r.resolveTxt(`AS${asn}.asn.cymru.com`))[0]?.join('').split('|').pop()?.trim() : undefined;
  return { ...(asn ? { asn: 'AS' + asn } : {}), ...(name ? { network: name } : {}), ...(cc ? { country: cc } : {}) };
}
