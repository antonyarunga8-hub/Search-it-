import { brand as b } from '@search-it/ui';

/** The full logo. Its colours come from .logo in globals.css, so it follows the theme and the dark staff menu. */
export function Logo({ height = 30 }: { height?: number }) {
  return <svg className="logo" viewBox={`0 0 ${b.width} ${b.height}`} width={Math.round((height * b.width) / b.height)} height={height} role="img" aria-label="Search-it">
    <g transform={b.markAt} strokeLinecap="round" strokeLinejoin="round" fill="none" strokeWidth="6"><path className="ring" d={b.handle} /><path className="ring lens" d={b.lens} /><circle cx="20.6" cy="28.5" r="2.9" fill={b.colors.white} /><path d="M28 28.5H34" stroke={b.colors.amber} strokeWidth="5.8" /></g>
    <g transform={b.wordAt}><path d={b.word} fill="currentColor" /><path className="hyphen" d={b.hyphen} strokeWidth="13.5" strokeLinecap="round" fill="none" /></g>
  </svg>;
}
