import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const safeEqual = (a: string, b: string) => { const x = Buffer.from(sha256(a)), y = Buffer.from(sha256(b)); return timingSafeEqual(x, y); };

export function encrypt(plain: string, key: Buffer): string {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), body.toString('base64url')].join('.');
}
export function decrypt(box: string, key: Buffer): string {
  const [v, iv, tag, body] = box.split('.');
  if (v !== 'v1' || !iv || !tag || !body) throw new Error('Unreadable ciphertext.');
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'), { authTagLength: 16 });
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8');
}

/* TOTP (RFC 6238): SHA-1, 6 digits, 30 seconds, which is what authenticator apps support. */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(buf: Buffer): string { let bits = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); return (bits.match(/.{1,5}/g) ?? []).map((x) => B32[parseInt(x.padEnd(5, '0'), 2)]).join(''); }
function unbase32(s: string): Buffer { const bits = [...s].map((c) => B32.indexOf(c).toString(2).padStart(5, '0')).join(''); return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2))); }
export const newTotpSecret = () => base32(randomBytes(20));
export function totpAt(secret: string, step: number): string {
  const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', unbase32(secret)).update(c).digest(), o = h[19]! & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
export const totpStep = (now = Date.now()) => Math.floor(now / 30_000);
/** Returns the accepted step, or null. Steps at or before `lastStep` are refused so a code works once. */
export function verifyTotp(secret: string, code: string, lastStep: number, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  for (const s of [totpStep(now), totpStep(now) - 1, totpStep(now) + 1]) if (s > lastStep && safeEqual(totpAt(secret, s), code)) return s;
  return null;
}
