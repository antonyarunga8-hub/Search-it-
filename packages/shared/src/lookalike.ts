import { normalizeDomain } from './domain.js';
import { parse } from 'tldts';
import { domainToUnicode } from './idn.js';

/**
 * Reference brands that are often impersonated. Each entry lists official registrable domains.
 * Being on this list is not an endorsement; it only lets us spot names that imitate them.
 */
export const REFERENCE_BRANDS: { name: string; domains: string[] }[] = [
  ['Google', 'google.com', 'gmail.com', 'google.co.ke', 'google.co.uk'], ['Microsoft', 'microsoft.com', 'live.com', 'office.com', 'microsoftonline.com', 'outlook.com'],
  ['Apple', 'apple.com', 'icloud.com'], ['Amazon', 'amazon.com', 'amazon.co.uk', 'amazon.de', 'amazonaws.com'], ['PayPal', 'paypal.com', 'paypal.me'],
  ['Facebook', 'facebook.com', 'fb.com'], ['Instagram', 'instagram.com'], ['WhatsApp', 'whatsapp.com', 'whatsapp.net'], ['Netflix', 'netflix.com'],
  ['LinkedIn', 'linkedin.com'], ['X', 'x.com', 'twitter.com'], ['TikTok', 'tiktok.com'], ['Telegram', 'telegram.org'], ['YouTube', 'youtube.com'],
  ['DHL', 'dhl.com'], ['FedEx', 'fedex.com'], ['UPS', 'ups.com'], ['USPS', 'usps.com'], ['Visa', 'visa.com'], ['Mastercard', 'mastercard.com'],
  ['American Express', 'americanexpress.com'], ['Chase', 'chase.com'], ['Wells Fargo', 'wellsfargo.com'], ['Bank of America', 'bankofamerica.com'],
  ['HSBC', 'hsbc.com', 'hsbc.co.uk'], ['Barclays', 'barclays.co.uk', 'barclays.com'], ['Standard Chartered', 'sc.com'], ['Santander', 'santander.com', 'santander.co.uk'],
  ['Coinbase', 'coinbase.com'], ['Binance', 'binance.com'], ['MetaMask', 'metamask.io'], ['Stripe', 'stripe.com'], ['Payoneer', 'payoneer.com'], ['Wise', 'wise.com'],
  ['GitHub', 'github.com'], ['Dropbox', 'dropbox.com'], ['Adobe', 'adobe.com'], ['DocuSign', 'docusign.com', 'docusign.net'], ['Zoom', 'zoom.us', 'zoom.com'],
  ['eBay', 'ebay.com', 'ebay.co.uk'], ['AliExpress', 'aliexpress.com'], ['Booking.com', 'booking.com'], ['Airbnb', 'airbnb.com'], ['Steam', 'steampowered.com', 'steamcommunity.com'],
  ['Roblox', 'roblox.com'], ['Spotify', 'spotify.com'], ['Yahoo', 'yahoo.com'], ['Safaricom', 'safaricom.co.ke', 'safaricom.com'], ['Equity Bank', 'equitybankgroup.com', 'equitygroupholdings.com'],
  ['KCB', 'kcbgroup.com'], ['Co-operative Bank of Kenya', 'co-opbank.co.ke'], ['Kenya Revenue Authority', 'kra.go.ke'], ['eCitizen', 'ecitizen.go.ke'], ['Jumia', 'jumia.co.ke', 'jumia.com'],
  ['MTN', 'mtn.com'], ['Airtel', 'airtel.com', 'airtel.co.ke', 'airtel.in'], ['Cloudflare', 'cloudflare.com'], ['Walmart', 'walmart.com'], ['Coca-Cola', 'coca-cola.com'],
].map(([name, ...domains]) => ({ name: name!, domains }));

const CONFUSABLES: Record<string, string> = {
  а: 'a', ɑ: 'a', α: 'a', à: 'a', á: 'a', â: 'a', ä: 'a', å: 'a', ã: 'a', ạ: 'a', ӓ: 'a', Ь: 'b', ь: 'b', с: 'c', ϲ: 'c', ç: 'c', ć: 'c', ԁ: 'd', ɗ: 'd', đ: 'd',
  е: 'e', ё: 'e', є: 'e', è: 'e', é: 'e', ê: 'e', ë: 'e', ẹ: 'e', ɡ: 'g', ğ: 'g', һ: 'h', і: 'i', ї: 'i', ı: 'i', í: 'i', ì: 'i', î: 'i', ï: 'i', ј: 'j', κ: 'k', к: 'k', ӏ: 'l', ł: 'l', ⅼ: 'l',
  м: 'm', ո: 'n', п: 'n', ñ: 'n', ń: 'n', о: 'o', ο: 'o', օ: 'o', ò: 'o', ó: 'o', ô: 'o', ö: 'o', õ: 'o', ø: 'o', ọ: 'o', р: 'p', ρ: 'p', ԛ: 'q', г: 'r', ѕ: 's', ś: 's', ş: 's', ș: 's', т: 't', τ: 't', ţ: 't', ț: 't',
  υ: 'u', ս: 'u', ù: 'u', ú: 'u', û: 'u', ü: 'u', ν: 'v', ѵ: 'v', ԝ: 'w', ѡ: 'w', х: 'x', χ: 'x', у: 'y', ү: 'y', ý: 'y', ÿ: 'y', ᴢ: 'z', ż: 'z', ź: 'z',
  '0': 'o', '1': 'l', '3': 'e', '5': 's', '7': 't',
};
export function skeleton(label: string): string {
  return [...label.toLowerCase()].map((c) => CONFUSABLES[c] ?? c).join('').replaceAll('rn', 'm').replaceAll('vv', 'w');
}
/** Optimal string alignment distance: one adjacent swap counts as a single edit. */
export function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const cost = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
  }
  return d[a.length]![b.length]!;
}

export type LookalikeTechnique = 'HOMOGLYPH' | 'TYPO' | 'BRAND_IN_NAME' | 'BRAND_IN_SUBDOMAIN' | 'OTHER_SUFFIX';
export interface LookalikeMatch { brand: string; officialDomain: string; technique: LookalikeTechnique; severity: 'HIGH' | 'MEDIUM' | 'LOW'; explanation: string }
const LURES = /(login|signin|secure|verify|account|update|support|wallet|pay|bank|billing|confirm|unlock|recover|refund|bonus|promo|prize|gift|kyc|auth|alert|service)/;

export function findLookalikes(input: string): LookalikeMatch[] {
  const n = normalizeDomain(input);
  if (REFERENCE_BRANDS.some((b) => b.domains.includes(n.registrable))) return [];
  const info = parse(n.hostname);
  const sld = domainToUnicode(info.domainWithoutSuffix ?? '');
  const sub = domainToUnicode(info.subdomain ?? '');
  const skel = skeleton(sld);
  const out: LookalikeMatch[] = [];
  for (const brand of REFERENCE_BRANDS) for (const official of brand.domains) {
    const label = parse(official).domainWithoutSuffix ?? '';
    if (label.length < 4) continue;
    const push = (technique: LookalikeTechnique, severity: LookalikeMatch['severity'], explanation: string) => out.push({ brand: brand.name, officialDomain: official, technique, severity, explanation });
    const target = skeleton(label);
    const words = sld.split(/[-_]/);
    if (sld !== label && skel === target) push('HOMOGLYPH', 'HIGH', `“${sld}” uses look-alike characters to resemble “${label}”.`);
    else if (sld === label) push('OTHER_SUFFIX', 'LOW', `Same name as ${official} but a different ending (.${n.suffix}). Brands often own several endings, so this may be legitimate.`);
    else if (label.length >= 5 && Math.abs(sld.length - label.length) <= 1 && editDistance(sld, label) === 1) push('TYPO', label.length >= 6 ? 'HIGH' : 'MEDIUM', `“${sld}” is one character away from “${label}”.`);
    else if ((words.some((w) => w === label || skeleton(w) === target) && words.length > 1) || (label.length >= 6 && skel.includes(target))) push('BRAND_IN_NAME', LURES.test(sld) ? 'HIGH' : 'MEDIUM', `The name contains “${label}” but is not ${official}.`);
    else if (sub && sub.split(/[.-]/).some((w) => w === label) ) push('BRAND_IN_SUBDOMAIN', 'HIGH', `“${label}” appears before the real domain, ${n.registrable}. The real owner controls ${n.registrable}, not ${official}.`);
  }
  const rank = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  const seen = new Set<string>();
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]).filter((m) => !seen.has(m.brand) && seen.add(m.brand)).slice(0, 5);
}
/** Mixed Latin and non-Latin characters in one label is a classic spoofing pattern. */
export function hasMixedScript(unicodeHost: string): boolean {
  return unicodeHost.split('.').some((l) => /\p{Script=Latin}/u.test(l) && /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}]/u.test(l));
}
