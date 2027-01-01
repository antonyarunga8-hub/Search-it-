/** IDN helpers that work in Node, browsers and React Native (no node:url import). RFC 3492 decoder. */
export function domainToASCII(host: string): string {
  try { return new URL('http://' + host).hostname; } catch { return ''; }
}
function decodeLabel(input: string): string {
  const out: number[] = []; let n = 128, i = 0, bias = 72;
  const basic = input.lastIndexOf('-');
  for (let j = 0; j < Math.max(basic, 0); j++) out.push(input.charCodeAt(j));
  for (let idx = basic > 0 ? basic + 1 : 0; idx < input.length;) {
    const oldi = i;
    for (let w = 1, k = 36; ; k += 36) {
      const c = input.charCodeAt(idx++);
      const digit = c >= 48 && c <= 57 ? c - 22 : c >= 97 && c <= 122 ? c - 97 : 36;
      if (digit >= 36 || Number.isNaN(c)) throw new Error('bad punycode');
      i += digit * w;
      const t = k <= bias ? 1 : k >= bias + 26 ? 26 : k - bias;
      if (digit < t) break;
      w *= 36 - t;
    }
    const len = out.length + 1;
    let delta = oldi === 0 ? Math.floor((i - oldi) / 700) : (i - oldi) >> 1;
    delta += Math.floor(delta / len);
    let k = 0;
    while (delta > 455) { delta = Math.floor(delta / 35); k += 36; }
    bias = k + Math.floor((36 * delta) / (delta + 38));
    n += Math.floor(i / len); i %= len;
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out);
}
export function domainToUnicode(host: string): string {
  return host.split('.').map((l) => { if (!l.startsWith('xn--')) return l; try { return decodeLabel(l.slice(4)); } catch { return l; } }).join('.');
}
