import ipaddr from 'ipaddr.js';
import { Resolver } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import type { LookupFunction } from 'node:net';

/** Raised when a request is refused by policy. Never contains internal addresses in its message. */
export class BlockedRequestError extends Error { constructor(message: string) { super(message); this.name = 'BlockedRequestError'; } }

/** DNS64 networks synthesise 64:ff9b::/96 addresses around an IPv4 address. Returns that IPv4 address, if any. */
export function nat64Target(address: string): string | null {
  if (!ipaddr.IPv6.isValid(address)) return null;
  const v6 = ipaddr.IPv6.parse(address);
  return v6.match(ipaddr.parseCIDR('64:ff9b::/96') as [ipaddr.IPv6, number]) ? v6.toByteArray().slice(12).join('.') : null;
}

/** Only globally routable unicast addresses may be contacted. */
export function isPublicAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  let ip = ipaddr.parse(address);
  if (ip.kind() === 'ipv6') {
    const v6 = ip as ipaddr.IPv6;
    const embedded = nat64Target(address);
    if (v6.isIPv4MappedAddress()) ip = v6.toIPv4Address();
    else if (embedded) ip = ipaddr.parse(embedded);
    else if (!v6.match(ipaddr.parseCIDR('2000::/3') as [ipaddr.IPv6, number])) return false;
  }
  return ip.range() === 'unicast';
}

const servers = process.env.DNS_SERVERS?.split(',').map((s) => s.trim()).filter(Boolean);
export function createResolver(): Resolver {
  const r = new Resolver({ timeout: 4000, tries: 2 });
  if (servers?.length) r.setServers(servers);
  return r;
}
export type ResolveFn = (host: string) => Promise<string[]>;
export const resolveAddresses: ResolveFn = async (host) => {
  const r = createResolver();
  const [a, aaaa] = await Promise.allSettled([r.resolve4(host), r.resolve6(host)]);
  return [...(a.status === 'fulfilled' ? a.value : []), ...(aaaa.status === 'fulfilled' ? aaaa.value : [])];
};

/**
 * Resolves once, checks every answer, and returns one address to connect to. Callers connect to exactly
 * that address, so a second DNS answer (rebinding) can never change the destination.
 * A single private answer rejects the whole host.
 */
export async function pinAddress(host: string, resolve: ResolveFn = resolveAddresses): Promise<string> {
  const literal = host.replace(/^\[|\]$/g, '');
  const addresses = ipaddr.isValid(literal) ? [literal] : await resolve(literal);
  if (!addresses.length) throw new Error('The host name did not resolve to an address.');
  if (!addresses.every(isPublicAddress)) throw new BlockedRequestError('The host resolves to a private or reserved network address, so it was not contacted.');
  return addresses.find((x) => ipaddr.parse(x).kind() === 'ipv4') ?? addresses[0]!;
}

export interface SafeRequest {
  method?: 'GET' | 'POST'; headers?: Record<string, string>; body?: string;
  timeoutMs?: number; maxBytes?: number; maxRedirects?: number; ports?: number[]; resolve?: ResolveFn; allowInvalidCertificate?: boolean;
}
export interface Hop { url: string; status: number; location?: string }
export interface SafeResponse { url: string; status: number; headers: http.IncomingHttpHeaders; body: string; truncated: boolean; hops: Hop[] }

export const USER_AGENT = 'Mozilla/5.0 (compatible; Search-it-Verifier/0.1)';

/** HTTP client for untrusted destinations: pinned DNS, public addresses only, bounded time, size and redirects. */
export async function safeFetch(target: string, o: SafeRequest = {}): Promise<SafeResponse> {
  const deadline = Date.now() + (o.timeoutMs ?? 10_000);
  const hops: Hop[] = [];
  let url = new URL(target);
  for (let i = 0; ; i++) {
    const res = await single(url, o, deadline);
    const location = res.headers.location;
    hops.push({ url: url.href, status: res.status, ...(location ? { location } : {}) });
    if (![301, 302, 303, 307, 308].includes(res.status) || !location) return { ...res, url: url.href, hops };
    if (i >= (o.maxRedirects ?? 5)) throw new BlockedRequestError(`Stopped after ${i} redirects.`);
    const next = new URL(location, url);
    // Credentials must never follow a redirect to another origin.
    if (next.origin !== url.origin && o.headers) o = { ...o, headers: Object.fromEntries(Object.entries(o.headers).filter(([k]) => !/^(authorization|auth-key|x-apikey|cookie)$/i.test(k))) };
    url = next;
  }
}
async function single(url: URL, o: SafeRequest, deadline: number): Promise<Omit<SafeResponse, 'hops' | 'url'>> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new BlockedRequestError('Only http and https addresses are allowed.');
  if (url.username || url.password) throw new BlockedRequestError('Addresses containing credentials are not allowed.');
  const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));
  if (!(o.ports ?? [80, 443]).includes(port)) throw new BlockedRequestError(`Port ${port} is not allowed.`);
  const address = await pinAddress(url.hostname, o.resolve);
  const family = address.includes(':') ? 6 : 4;
  const lookup: LookupFunction = (_h, opts, cb) => (opts.all ? (cb as any)(null, [{ address, family }]) : cb(null, address, family));
  const max = o.maxBytes ?? 1_000_000;
  const left = deadline - Date.now();
  if (left <= 0) throw new Error('The request timed out.');
  return new Promise((resolve, reject) => {
    const mod = url.protocol === 'https:' ? https : http;
    const req = mod.request(url, { method: o.method ?? 'GET', agent: false, lookup, rejectUnauthorized: !o.allowInvalidCertificate, maxHeaderSize: 32_768,
      headers: { 'user-agent': USER_AGENT, accept: '*/*', 'accept-encoding': 'identity', ...o.headers, ...(o.body ? { 'content-length': String(Buffer.byteLength(o.body)) } : {}) } }, (res) => {
      const chunks: Buffer[] = []; let size = 0, done = false;
      const finish = (truncated: boolean) => { if (done) return; done = true; clearTimeout(timer); resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).subarray(0, max).toString('utf8'), truncated }); if (truncated) req.destroy(); };
      res.on('data', (c: Buffer) => { chunks.push(c); size += c.length; if (size > max) finish(true); });
      res.on('end', () => finish(false));
      res.on('error', (e) => { if (!done) reject(e); });
    });
    const timer = setTimeout(() => req.destroy(new Error('The request timed out.')), left);
    req.on('error', (e) => { clearTimeout(timer); reject(e); });
    if (o.body) req.write(o.body);
    req.end();
  });
}
/** Turns low-level network errors into short, non-sensitive text. */
export function describeError(e: unknown): string {
  const err = e as NodeJS.ErrnoException;
  if (e instanceof BlockedRequestError) return e.message;
  const map: Record<string, string> = { ECONNREFUSED: 'The connection was refused.', ECONNRESET: 'The connection was closed unexpectedly.', ETIMEDOUT: 'The connection timed out.', ETIMEOUT: 'The DNS query timed out.', ENOTFOUND: 'The name was not found.', ENODATA: 'No matching record exists.', ESERVFAIL: 'The DNS server reported a failure.', EHOSTUNREACH: 'The host could not be reached.', ENETUNREACH: 'The network could not be reached.' };
  if (err?.code && map[err.code]) return map[err.code]!;
  if (err?.code && /CERT|SSL|TLS|ALTNAME|SELF_SIGNED|UNABLE_TO/.test(err.code)) return 'The TLS certificate was not accepted.';
  return err?.message === 'The request timed out.' || /did not resolve/.test(err?.message ?? '') ? err.message : 'The request failed.';
}
