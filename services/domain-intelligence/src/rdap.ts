import { safeFetch } from './net-guard.js';
import { runCheck } from './check.js';

const BOOTSTRAP = 'https://data.iana.org/rdap/dns.json';
let cache: { at: number; map: Map<string, string> } | null = null;
async function serverFor(tld: string): Promise<string | undefined> {
  if (!cache || Date.now() - cache.at > 86_400_000) {
    const res = await safeFetch(BOOTSTRAP, { maxBytes: 2_000_000 });
    if (res.status !== 200) throw new Error('bootstrap');
    const json = JSON.parse(res.body) as { services: [string[], string[]][] };
    cache = { at: Date.now(), map: new Map(json.services.flatMap(([tlds, urls]) => tlds.map((t) => [t, urls.find((u) => u.startsWith('https:')) ?? urls[0]!] as const))) };
  }
  return cache.map.get(tld);
}
export interface Registration { registrar?: string; registeredAt?: string; expiresAt?: string; ageDays?: number; statuses: string[]; dnssec?: boolean }
export function parseRdap(json: any, now = Date.now()): Registration {
  const event = (a: string) => (json.events ?? []).find((e: any) => e.eventAction === a)?.eventDate as string | undefined;
  const iso = (d?: string) => { const t = d ? Date.parse(d) : NaN; return Number.isNaN(t) ? undefined : new Date(t).toISOString(); };
  const registrar = (json.entities ?? []).find((e: any) => e.roles?.includes('registrar'));
  const name = registrar?.vcardArray?.[1]?.find((v: any) => v[0] === 'fn')?.[3] as string | undefined;
  const registeredAt = iso(event('registration')), expiresAt = iso(event('expiration'));
  return { ...(name ? { registrar: name } : {}), ...(registeredAt ? { registeredAt, ageDays: Math.floor((now - Date.parse(registeredAt)) / 86_400_000) } : {}), ...(expiresAt ? { expiresAt } : {}), statuses: json.status ?? [], ...(json.secureDNS ? { dnssec: !!json.secureDNS.delegationSigned } : {}) };
}
export async function rdapChecks(domain: string): Promise<{ registration: Registration | null; checks: ReturnType<typeof runCheck>[] }> {
  let registration: Registration | null = null, missing = false, noServer = false, server: string | undefined, failure: unknown;
  const t = Date.now();
  try {
    server = await serverFor(domain.split('.').pop()!);
    if (!server) noServer = true;
    else {
      const res = await safeFetch(server.replace(/\/?$/, '/') + 'domain/' + domain, { headers: { accept: 'application/rdap+json, application/json' }, timeoutMs: 12_000 });
      if (res.status === 404) missing = true;
      else if (res.status !== 200) throw new Error('status');
      else registration = parseRdap(JSON.parse(res.body));
    }
  } catch (e) { failure = e; }
  void t;
  const source = { name: server ? `RDAP (${new URL(server).hostname})` : 'RDAP', url: 'https://data.iana.org/rdap/' };
  const gate = () => {
    if (failure) throw failure;
    if (noServer) return { status: 'UNAVAILABLE' as const, summary: 'The registry for this ending does not publish an RDAP service.' };
    if (missing) return { status: 'WARN' as const, summary: 'The registry has no record of this domain.', data: { registered: false } };
    return null;
  };
  return { registration, checks: [
    runCheck({ id: 'rdap.registration', dimension: 'registration', title: 'Registration record', source, confidence: 'HIGH', limitations: ['Registrant names are usually redacted for privacy, so this does not show who owns the domain.'] }, async () => {
      const g = gate(); if (g) return g;
      const r = registration!, hold = r.statuses.filter((s) => /hold/i.test(s));
      if (hold.length) return { status: 'FAIL', summary: `The registry has suspended this domain (${hold.join(', ')}).`, data: { ...r } };
      const exp = r.expiresAt ? Date.parse(r.expiresAt) - Date.now() : null;
      if (exp !== null && exp < 0) return { status: 'WARN', summary: 'The registration date has passed its expiry.', data: { ...r } };
      return { status: 'PASS', summary: `Registered${r.registrar ? ` through ${r.registrar.replace(/\.$/, "")}` : ''}.`, data: { ...r } };
    }),
    runCheck({ id: 'rdap.age', dimension: 'registration', title: 'Domain age', source, confidence: 'HIGH', limitations: ['Age alone proves nothing: old domains can be sold or hacked, and new businesses have new domains.'] }, async () => {
      const g = gate(); if (g) return { ...g, status: 'UNAVAILABLE', summary: g.summary };
      const age = registration!.ageDays;
      if (age === undefined) return { status: 'UNAVAILABLE', summary: 'The registry did not publish a registration date.' };
      const data = { registeredAt: registration!.registeredAt, ageDays: age };
      if (age < 90) return { status: 'WARN', summary: `Registered only ${age} day${age === 1 ? '' : 's'} ago. Many scam sites are very new.`, data };
      return { status: 'PASS', summary: age >= 730 ? `Registered about ${Math.floor(age / 365.25)} years ago.` : `Registered ${age} days ago.`, data };
    }),
  ] };
}
