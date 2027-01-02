// The Search-it mark: a lens with the shoulders of a shield. Inside it, the dot found in every domain name and the
// hyphen from our own. It deliberately has no tick, because Search-it never declares a website safe.
import { readFileSync } from 'node:fs';

export const palette = { navy: '#123a6b', ink: '#101c2c', amber: '#f2b632', amberDeep: '#b36b00', white: '#ffffff', mist: '#f3f6f8', night: '#0c1420' };
export const LENS = 'M27.5 11C32 14.5 37 15.5 42 15.5V29A14.5 14.5 0 0 1 13 29V15.5C18 15.5 23 14.5 27.5 11Z';
export const HANDLE = 'M38.5 40.5 50 52';
const word = JSON.parse(readFileSync(new URL('./wordmark.json', import.meta.url), 'utf8'));

/** Draws the mark on a 64 by 64 grid. `small` drops the dot, which disappears below about 24 pixels. */
export function mark({ ring, fill = 'none', dot, hyphen, small = false }) {
  const line = `fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  const inside = small ? `<path d="M22 28.5H33" stroke="${hyphen}" stroke-width="7" ${line}/>` : `<circle cx="20.6" cy="28.5" r="2.9" fill="${dot}"/><path d="M28 28.5H34" stroke="${hyphen}" stroke-width="5.8" ${line}/>`;
  return `<path d="${HANDLE}" stroke="${ring}" stroke-width="6" ${line}/><path d="${LENS}" fill="${fill}" stroke="${ring}" stroke-width="6" stroke-linejoin="round"/>${inside}`;
}
export const styles = {
  light: { mark: { ring: palette.navy, fill: palette.navy, dot: palette.white, hyphen: palette.amber }, text: palette.ink, hyphen: palette.amberDeep },
  dark: { mark: { ring: palette.white, fill: palette.navy, dot: palette.white, hyphen: palette.amber }, text: palette.white, hyphen: palette.amber },
};
export const mono = (c) => ({ mark: { ring: c, dot: c, hyphen: c }, text: c, hyphen: c });

const svg = (viewBox, body, label = 'Search-it') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" role="img" aria-label="${label}"><title>${label}</title>${body}</svg>\n`;
/** Cap height 66.8 units. The word sits on the baseline at y 88. */
export const wordmark = (text, hyphen) => { const h = word.hyphen, a = h.x + 9.5, b = h.x + h.advance - 10; return `<path d="${word.search}${word.it}" fill="${text}"/><path d="M${a.toFixed(1)} -25H${b.toFixed(1)}" stroke="${hyphen}" stroke-width="13.5" stroke-linecap="round" fill="none"/>`; };
const SCALE = 2.5, GAP = 126;
export const lockup = (s) => `<g transform="translate(-24.5 -19)scale(${SCALE})">${mark(s.mark)}</g><g transform="translate(${GAP} 88)">${wordmark(s.text, s.hyphen)}</g>`;
export const LOCKUP = { width: Math.ceil(GAP + word.width), height: 120 };
export const logo = (s) => svg(`0 0 ${LOCKUP.width} ${LOCKUP.height}`, lockup(s));
export const symbol = (s) => svg('7 8 48 48', mark(s.mark));
/** The mark on a navy tile. `radius` 0 is for stores, which cut the corners themselves. */
export const tile = ({ radius = 14, scale = 1, small = false } = {}) => svg('0 0 64 64', `<rect width="64" height="64" rx="${radius}" fill="${palette.navy}"/><g transform="translate(32 32)scale(${scale})translate(-31.5 -31.5)">${mark({ ...styles.dark.mark, fill: 'none', small })}</g>`);
/** The shapes the web and desktop apps draw inline, so the logo follows the theme. */
export const shapes = { width: LOCKUP.width, height: LOCKUP.height, markAt: `translate(-24.5 -19)scale(${SCALE})`, wordAt: `translate(${GAP} 88)`, lens: LENS, handle: HANDLE, word: word.search + word.it, hyphen: `M${(word.hyphen.x + 9.5).toFixed(1)} -25H${(word.hyphen.x + word.hyphen.advance - 10).toFixed(1)}` };
export { svg };
