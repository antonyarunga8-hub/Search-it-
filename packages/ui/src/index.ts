/** Search-it design tokens. tokens.css holds the same values for the web; tests keep both in step. */
export const colors = {
  light: { bg: '#f3f6f8', surface: '#ffffff', sunken: '#e8edf1', ink: '#101c2c', muted: '#51606f', line: '#cfd8df', brand: '#123a6b', brandInk: '#ffffff', accent: '#f2b632', accentInk: '#1c1503', good: '#17683f', goodBg: '#dff1e6', warn: '#8a4b00', warnBg: '#fdeccb', bad: '#a51d2d', badBg: '#fbdfe1', unknown: '#4b5868', unknownBg: '#e3e8ed', logoRing: '#123a6b', logoHyphen: '#b36b00' },
  dark: { bg: '#0c1420', surface: '#142030', sunken: '#0f1927', ink: '#eaf0f6', muted: '#a3b1c0', line: '#2a394b', brand: '#8fb9ee', brandInk: '#0b1a2e', accent: '#f2b632', accentInk: '#1c1503', good: '#7fd6a4', goodBg: '#12382a', warn: '#f6c56b', warnBg: '#3d2c0c', bad: '#ff9aa3', badBg: '#451a22', unknown: '#b6c2cf', unknownBg: '#223042', logoRing: '#ffffff', logoHyphen: '#f2b632' },
} as const;
export { brand } from './brand.js';
export const radius = { sm: 4, md: 8, lg: 14 } as const;
export const space = [0, 4, 8, 12, 16, 24, 32, 48, 72] as const;
export const riskTone = { NO_WARNINGS_FOUND: 'good', CAUTION: 'warn', HIGH_RISK: 'bad', INSUFFICIENT_EVIDENCE: 'unknown' } as const;
export const statusTone = { PASS: 'good', INFO: 'unknown', WARN: 'warn', FAIL: 'bad', UNAVAILABLE: 'unknown', NOT_CONFIGURED: 'unknown', ERROR: 'unknown' } as const;
export const statusLabel = { PASS: 'Passed', INFO: 'Information', WARN: 'Warning', FAIL: 'Problem', UNAVAILABLE: 'Unavailable', NOT_CONFIGURED: 'Not configured', ERROR: 'Check failed' } as const;
export type Tone = 'good' | 'warn' | 'bad' | 'unknown';
