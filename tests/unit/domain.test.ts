import { describe, expect, it } from 'vitest';
import { editDistance, findLookalikes, normalizeDomain, parseCsv, searchHelp, toCsv, tryNormalize } from '@search-it/shared';
describe('domain normalisation', () => {
  it.each([['https://WWW.Example.com:443/a?b#c', 'www.example.com', 'example.com'], ['example.co.ke', 'example.co.ke', 'example.co.ke'], ['  shop.example.co.uk. ', 'shop.example.co.uk', 'example.co.uk'], ['https://paypal.com@evil.example.org/x', 'evil.example.org', 'example.org'], ['bücher.de', 'xn--bcher-kva.de', 'xn--bcher-kva.de']])('%s', (i, host, reg) => { const n = normalizeDomain(i); expect([n.hostname, n.registrable]).toEqual([host, reg]); });
  it('unwraps pasted text and stays fast on hostile input', () => { expect(normalizeDomain(`<"example.com">,`).hostname).toBe('example.com'); const t = performance.now(); expect(tryNormalize(')'.repeat(200_000) + 'x')).toBeNull(); expect(performance.now() - t).toBeLessThan(500); });
  it.each(['', 'localhost', '127.0.0.1', 'http://[::1]/', '2130706433', 'http://0x7f.1/', 'a b.com', 'co.uk', 'server.internal', 'x'.repeat(64) + '.com', 'javascript:alert(1)', 'file:///etc/passwd'])('refuses %s', (i) => expect(tryNormalize(i)).toBeNull());
});
describe('look-alike names', () => {
  it.each(['paypa1.com', 'xn--pypal-4ve.com', 'paypal.com.account-check.net'])('flags %s', (d) => { const m = findLookalikes(d); expect(m.length).toBeGreaterThan(0); expect(m[0]!.severity).not.toBe('LOW'); });
  it.each(['paypal.com', 'www.paypal.com', 'wikipedia.org', 'example.com'])('does not flag %s', (d) => expect(findLookalikes(d).filter((m) => m.severity !== 'LOW')).toEqual([]));
  it('measures edit distance', () => { expect(editDistance('paypal', 'paypla')).toBeLessThanOrEqual(2); expect(editDistance('a', 'a')).toBe(0); });
});
describe('CSV', () => {
  it('reads quotes, commas and line breaks', () => expect(parseCsv('name,email\r\n"Doe, ""J""",j@example.com\r\n"two\nlines",k@example.com')).toEqual([{ name: 'Doe, "J"', email: 'j@example.com' }, { name: 'two\nlines', email: 'k@example.com' }]));
  it('stops spreadsheet formulas in exports', () => { const out = toCsv([{ a: '=HYPERLINK("http://x")', b: '+1', c: '@x', d: '-2+3' }]).split(/\r?\n/)[1]!; expect(out).not.toMatch(/(^|,)"?[=+@-]/); });
});
it('finds help by everyday words', () => expect(searchHelp('I typed my password into a bad site')[0]?.id).toBe('i-entered-details'));
