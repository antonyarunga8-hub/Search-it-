import { createHmac, randomBytes } from 'node:crypto';
import { expect, it } from 'vitest';
import { base32, decrypt, encrypt, totpAt, verifyTotp } from '@search-it/api/crypto';
import { mpesa, payoneer, stripe, toMinor } from '@search-it/api/payments/providers';
import { permissionsFor, ROLES } from '@search-it/contracts';
it('matches the RFC 6238 test vectors', () => { const s = base32(Buffer.from('12345678901234567890')); for (const [t, c] of [[59, '287082'], [1111111109, '081804'], [20000000000, '353130']] as const) expect(totpAt(s, Math.floor(t / 30))).toBe(c); });
it('accepts each code once', () => { const s = base32(Buffer.alloc(20, 3)), now = Date.now(), step = Math.floor(now / 30000), c = totpAt(s, step); expect(verifyTotp(s, c, 0, now)).toBe(step); expect(verifyTotp(s, c, step, now)).toBeNull(); });
it('detects changed ciphertext', () => { const k = randomBytes(32), b = encrypt('secret', k); expect(decrypt(b, k)).toBe('secret'); expect(() => decrypt(b.slice(0, -3) + 'AAA', k)).toThrow(); expect(() => decrypt(b, randomBytes(32))).toThrow(); });
it('checks Stripe signatures and their age', () => {
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_fixture'; const raw = Buffer.from('{"id":"evt_1"}'), t = 1_800_000_000, sig = (at: number, body = raw) => `t=${at},v1=${createHmac('sha256', 'whsec_fixture').update(`${at}.`).update(body).digest('hex')}`;
  expect(stripe.verify(raw, sig(t), t * 1000)?.id).toBe('evt_1'); expect(stripe.verify(raw, sig(t, Buffer.from('{}')), t * 1000)).toBeNull(); expect(stripe.verify(raw, sig(t), (t + 301) * 1000)).toBeNull(); expect(stripe.verify(raw, undefined, t * 1000)).toBeNull();
});
it('converts amounts without rounding errors', () => { expect(toMinor('19.99')).toBe(1999); expect(toMinor('0.1')).toBe(10); });
it('says Payoneer is unavailable and M-Pesa is unconfigured without keys', () => { delete process.env.MPESA_CONSUMER_KEY; expect(payoneer.status().state).toBe('UNAVAILABLE'); expect(mpesa.status().state).toBe('NOT_CONFIGURED'); });
it('gives ordinary users no staff permissions and only administrators system control', () => { expect(permissionsFor(['USER'])).toEqual([]); for (const r of ROLES) if (r !== 'ADMIN') expect(permissionsFor([r])).not.toContain('users.manage'); });
