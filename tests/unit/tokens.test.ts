import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { colors } from '@search-it/ui';
const css = readFileSync(new URL('../../packages/ui/tokens.css', import.meta.url), 'utf8').split('\n'), kebab = (s: string) => s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05); };
describe.each(['light', 'dark'] as const)('%s colours', (mode) => {
  const c = colors[mode];
  it('match the CSS file', () => { const line = css.find((l) => (mode === 'light' ? l.startsWith(':root {') : l.startsWith(':root[data-theme="dark"]')))!; for (const [k, v] of Object.entries(c)) expect(line).toContain(`--${kebab(k)}: ${v};`); });
  it.each([['ink', 'bg'], ['ink', 'surface'], ['muted', 'bg'], ['muted', 'surface'], ['brand', 'bg'], ['brandInk', 'brand'], ['accentInk', 'accent'], ['good', 'goodBg'], ['warn', 'warnBg'], ['bad', 'badBg'], ['unknown', 'unknownBg']] as const)('%s on %s is readable (WCAG AA)', (a, b) => expect(ratio(c[a], c[b])).toBeGreaterThanOrEqual(4.5));
});
