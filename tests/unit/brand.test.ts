import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { brand } from '@search-it/ui';
import { mailHtml } from '@search-it/workers';
// @ts-expect-error plain JavaScript, used only to draw the files
import { logo, shapes, styles } from '../../packages/ui/brand/mark.mjs';
const file = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url));

describe('brand files', () => {
  it('match the mark they are drawn from', () => { expect(brand).toMatchObject(shapes); expect(file('assets/brand/logo-light.svg').toString()).toBe(logo(styles.light)); expect(file('assets/brand/logo-dark.svg').toString()).toBe(logo(styles.dark)); });
  it('do not need an installed font', () => { for (const n of ['logo-primary', 'logo-light', 'logo-dark', 'logo-monochrome', 'logo-symbol', 'app-icon']) expect(file(`assets/brand/${n}.svg`).toString()).not.toMatch(/<text|font-family|<image|href=/); });
  it('have the sizes each platform expects', () => {
    const size = (p: string) => { const b = file(p); return [b.subarray(1, 4).toString(), b.readUInt32BE(16), b.readUInt32BE(20)]; };
    expect(size('apps/mobile/assets/icon.png')).toEqual(['PNG', 1024, 1024]); expect(size('apps/mobile/assets/adaptive.png')).toEqual(['PNG', 1024, 1024]); expect(size('apps/web/public/icons/icon-192.png')).toEqual(['PNG', 192, 192]); expect(size('apps/web/public/icons/apple-touch-icon.png')).toEqual(['PNG', 180, 180]);
    const ico = file('apps/web/public/favicon.ico'); expect([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)]).toEqual([0, 1, 6]);
  });
  it('give the App Store an icon without transparency', () => expect(file('apps/mobile/assets/icon.png')[25]! & 4).toBe(0));
});
describe('branded email', () => {
  it('escapes names and never lets them add markup or links', () => { const h = mailHtml('Hello <img src=x onerror=alert(1)> "A" & B,\n\nOpen javascript:alert(1)'); expect(h).not.toContain('<img src=x'); expect(h).toContain('&#60;img src=x'); expect(h).not.toMatch(/href="javascript/); });
  it('links the web address it was given and keeps the query intact', () => { const h = mailHtml('Use this link:\nhttps://example.com/reset?token=abc&x=1'); expect(h).toContain('<a href="https://example.com/reset?token=abc&#38;x=1"'); });
  it('loads nothing from a server', () => expect(mailHtml('Hi').match(/src="[^"]+"/g)).toEqual(['src="cid:logo"']));
});
