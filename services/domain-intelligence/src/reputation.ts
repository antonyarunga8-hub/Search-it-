import { Resolver } from 'node:dns/promises';
import type { IntegrationStatus } from '@search-it/contracts';
import { safeFetch } from './net-guard.js';
import { runCheck, type CheckResult } from './check.js';

const LIMIT = ['A clean result only means this source has not listed the domain yet. New threats take time to appear.'];
interface Adapter { id: string; name: string; url: string; env: string[]; enabled: () => boolean; lookup: (host: string) => Promise<CheckResult>; note?: string }

async function doh(base: string, host: string): Promise<{ Status: number; Answer?: { type: number; data: string }[] }> {
  const r = await safeFetch(`${base}?name=${encodeURIComponent(host)}&type=A`, { headers: { accept: 'application/dns-json' }, timeoutMs: 7000 });
  if (r.status !== 200) throw new Error('status');
  return JSON.parse(r.body);
}
const json = async (url: string, o: Parameters<typeof safeFetch>[1]) => { const r = await safeFetch(url, { timeoutMs: 10_000, ...o }); return { status: r.status, data: r.body ? JSON.parse(r.body) : null }; };

let phish: { at: number; hosts: Set<string> } | null = null;
export const ADAPTERS: Adapter[] = [
  { id: 'reputation.cloudflare', name: 'Cloudflare security DNS', url: 'https://developers.cloudflare.com/1.1.1.1/setup/#1111-for-families', env: [], enabled: () => true, async lookup(host) {
    const r = await doh('https://security.cloudflare-dns.com/dns-query', host);
    if (r.Answer?.some((a) => a.data === '0.0.0.0')) return { status: 'FAIL', summary: 'Cloudflare blocks this domain as malicious.', data: { blocked: true } };
    if (r.Status !== 0) return { status: 'UNAVAILABLE', summary: 'Cloudflare did not return an address, so no conclusion can be drawn.' };
    return { status: 'PASS', summary: 'Not blocked by Cloudflare’s malware filter.', data: { blocked: false } };
  } },
  { id: 'reputation.quad9', name: 'Quad9 threat-blocking DNS', url: 'https://quad9.net/service/threat-blocking/', env: [], enabled: () => true, async lookup(host) {
    // 9.9.9.9 answers "no such name" for blocked domains. 9.9.9.10 is the same service without blocking.
    const ask = async (server: string) => {
      const r = new Resolver({ timeout: 3000, tries: 2 }); r.setServers([server]);
      try { return (await r.resolve4(host)).length ? 'ADDRESS' : 'NONE'; } catch (e) { const c = (e as NodeJS.ErrnoException).code; if (c === 'ENOTFOUND') return 'NXDOMAIN'; if (c === 'ENODATA') return 'NONE'; throw e; }
    };
    const filtered = await ask('9.9.9.9');
    if (filtered === 'ADDRESS') return { status: 'PASS', summary: 'Not blocked by Quad9’s threat feeds.', data: { blocked: false } };
    if (filtered === 'NXDOMAIN' && (await ask('9.9.9.10')) === 'ADDRESS') return { status: 'FAIL', summary: 'Quad9 blocks this domain as malicious.', data: { blocked: true } };
    return { status: 'UNAVAILABLE', summary: 'Quad9 did not return an address, so no conclusion can be drawn.' };
  } },
  { id: 'reputation.openphish', name: 'OpenPhish community feed', url: 'https://openphish.com/phishing_feeds.html', env: ['OPENPHISH_ENABLED'], note: 'Off by default. Check OpenPhish’s terms for commercial use before turning it on.', enabled: () => process.env.OPENPHISH_ENABLED === 'true', async lookup(host) {
    if (!phish || Date.now() - phish.at > 6 * 3_600_000) {
      const r = await safeFetch('https://openphish.com/feed.txt', { maxBytes: 5_000_000, timeoutMs: 15_000 });
      if (r.status !== 200) throw new Error('status');
      phish = { at: Date.now(), hosts: new Set(r.body.split('\n').flatMap((l) => { try { return [new URL(l.trim()).hostname]; } catch { return []; } })) };
    }
    return phish.hosts.has(host) ? { status: 'FAIL', summary: 'OpenPhish lists this host as an active phishing site.' } : { status: 'PASS', summary: `Not in the current list of ${phish.hosts.size} phishing hosts.` };
  } },
  { id: 'reputation.safebrowsing', name: 'Google Safe Browsing', url: 'https://developers.google.com/safe-browsing', env: ['GOOGLE_SAFE_BROWSING_KEY'], note: 'The free API is for non-commercial use. Google Web Risk is the commercial service.', enabled: () => !!process.env.GOOGLE_SAFE_BROWSING_KEY, async lookup(host) {
    const { status, data } = await json('https://safebrowsing.googleapis.com/v4/threatMatches:find', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GOOGLE_SAFE_BROWSING_KEY! }, body: JSON.stringify({ client: { clientId: 'search-it', clientVersion: '0.1.0' }, threatInfo: { threatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE'], platformTypes: ['ANY_PLATFORM'], threatEntryTypes: ['URL'], threatEntries: [{ url: `http://${host}/` }, { url: `https://${host}/` }] } }) });
    if (status !== 200) throw new Error('status');
    const types = [...new Set((data.matches ?? []).map((m: any) => m.threatType as string))];
    return types.length ? { status: 'FAIL', summary: `Google lists this site for ${types.join(', ').toLowerCase().replaceAll('_', ' ')}.`, data: { types } } : { status: 'PASS', summary: 'Not listed by Google Safe Browsing.' };
  } },
  { id: 'reputation.urlhaus', name: 'URLhaus (abuse.ch)', url: 'https://urlhaus.abuse.ch/api/', env: ['URLHAUS_AUTH_KEY'], enabled: () => !!process.env.URLHAUS_AUTH_KEY, async lookup(host) {
    const { status, data } = await json('https://urlhaus-api.abuse.ch/v1/host/', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'auth-key': process.env.URLHAUS_AUTH_KEY! }, body: new URLSearchParams({ host }).toString() });
    if (status !== 200) throw new Error('status');
    if (data.query_status === 'no_results') return { status: 'PASS', summary: 'URLhaus has no record of malware on this host.' };
    if (data.query_status !== 'ok') throw new Error('status');
    const online = (data.urls ?? []).filter((u: any) => u.url_status === 'online').length;
    return { status: online ? 'FAIL' : 'WARN', summary: online ? `URLhaus lists ${online} active malware link${online > 1 ? 's' : ''} on this host.` : 'URLhaus recorded malware here in the past; none is active now.', data: { urlCount: Number(data.url_count), online } };
  } },
  { id: 'reputation.virustotal', name: 'VirusTotal', url: 'https://docs.virustotal.com/reference/overview', env: ['VIRUSTOTAL_API_KEY'], note: 'The public API is not licensed for commercial products. Use a premium key in production.', enabled: () => !!process.env.VIRUSTOTAL_API_KEY, async lookup(host) {
    const { status, data } = await json(`https://www.virustotal.com/api/v3/domains/${host}`, { headers: { 'x-apikey': process.env.VIRUSTOTAL_API_KEY! } });
    if (status === 404) return { status: 'INFO', summary: 'VirusTotal has no record of this domain.' };
    if (status !== 200) throw new Error('status');
    const s = data.data.attributes.last_analysis_stats, bad = s.malicious + s.suspicious;
    return { status: s.malicious >= 3 ? 'FAIL' : bad ? 'WARN' : 'PASS', summary: bad ? `${bad} security vendors flag this domain.` : 'No security vendor flags this domain.', data: { ...s } };
  } },
];
export const reputationChecks = (host: string, exists: boolean) => ADAPTERS.map((a) =>
  runCheck({ id: a.id, dimension: 'reputation', title: a.name, source: { name: a.name, url: a.url }, limitations: LIMIT, confidence: 'MEDIUM' }, async () => {
    if (!a.enabled()) return { status: 'NOT_CONFIGURED', summary: 'This source is not connected, so it was not checked.' };
    if (!exists) return { status: 'UNAVAILABLE', summary: 'The name does not resolve, so it was not looked up.' };
    return a.lookup(host);
  }));
export const reputationStatus = (): IntegrationStatus[] => ADAPTERS.map((a) => ({ id: a.id, name: a.name, category: 'Threat intelligence', state: a.enabled() ? 'READY_PRODUCTION' : 'NOT_CONFIGURED', detail: a.note ?? (a.env.length ? 'Needs an API key.' : 'No key needed.'), requiredEnv: a.env }));
