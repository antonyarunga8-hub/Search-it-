import { expect, it } from 'vitest';
import { claimedBrand, extractMetadata } from '@search-it/domain-intelligence';
const page = (body: string) => extractMetadata({ url: 'https://shop.example.com/', status: 200, headers: {}, body });
it('reads the title and description and notices password fields', () => { const r = page('<html><head><title> My &amp; shop </title><meta name="description" content="Shoes"></head><body><form><input type="password"></form></body></html>'); expect(r.metadata).toMatchObject({ title: 'My & shop', description: 'Shoes' }); expect(r.passwordField).toBe(true); expect(page('<title>Plain</title>').passwordField).toBe(false); });
it('notices a page that presents itself as a known brand on another domain', () => { expect(claimedBrand('example.com', page('<title>PayPal: Log in</title>').metadata)?.name).toBe('PayPal'); expect(claimedBrand('paypal.com', page('<title>PayPal: Log in</title>').metadata)).toBeNull(); });
it('handles hostile markup in bounded time', () => { const t = performance.now(); page('<div>'.repeat(60_000) + '<title>x</title>'); page('<'.repeat(200_000)); page('<a href="'.repeat(40_000)); expect(performance.now() - t).toBeLessThan(5000); });
