import { parse } from 'tldts';
import { domainToASCII, domainToUnicode } from './idn.js';

export class DomainInputError extends Error { constructor(message: string) { super(message); this.name = 'DomainInputError'; } }

export interface NormalizedDomain { hostname: string; unicode: string; registrable: string; suffix: string; isSubdomain: boolean }

/** Removes quotes and brackets that come along with pasted text. One pass from each end, so long input stays cheap. */
function unwrap(text: string): string {
  let start = 0, end = text.length;
  while (start < end && `<"'(`.includes(text[start]!)) start++;
  while (end > start && `>"'),`.includes(text[end - 1]!)) end--;
  return text.slice(start, end);
}

/** Accepts a bare domain, URL or pasted text and returns a canonical public hostname. */
export function normalizeDomain(raw: string): NormalizedDomain {
  let value = unwrap(raw.trim());
  if (!value) throw new DomainInputError('Enter a domain or web address.');
  if (value.length > 2048) throw new DomainInputError('That address is too long.');
  if (/\s/.test(value)) throw new DomainInputError('A domain cannot contain spaces.');
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(value);
  if (scheme && !/^https?$/i.test(scheme[1]!)) throw new DomainInputError('Only http and https addresses can be checked.');
  if (!scheme) value = 'https://' + value;
  let url: URL;
  try { url = new URL(value); } catch { throw new DomainInputError('That does not look like a valid domain or web address.'); }
  const hostname = domainToASCII(url.hostname.replace(/\.$/, '').toLowerCase());
  if (!hostname) throw new DomainInputError('That does not look like a valid domain.');
  const info = parse(hostname, { allowPrivateDomains: false });
  if (info.isIp) throw new DomainInputError('IP addresses cannot be checked. Enter a domain name.');
  if (!info.domain || !info.publicSuffix || !(info.isIcann ?? false)) throw new DomainInputError('That domain does not end in a recognised public suffix.');
  if (hostname.length > 253 || hostname.split('.').some((l) => !/^(?!-)[a-z0-9-]{1,63}(?<!-)$/.test(l) && !/^_[a-z0-9-]+$/.test(l))) throw new DomainInputError('That domain contains characters that are not allowed.');
  return { hostname, unicode: domainToUnicode(hostname), registrable: info.domain, suffix: info.publicSuffix, isSubdomain: hostname !== info.domain };
}
export function tryNormalize(raw: string): NormalizedDomain | null { try { return normalizeDomain(raw); } catch { return null; } }
