'use client';
import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, useApi } from '@/lib/api';

export function Brand({ href = '/' }: { href?: string }) { return <Link className="brand" href={href}><img src="/icon.svg" alt="" width={32} height={32} />Search-it</Link>; }
const LINKS: [string, string][] = [['/search', 'Search'], ['/directory', 'Directory'], ['/assistant', 'Assistant'], ['/pricing', 'Plans'], ['/blog', 'Articles'], ['/help', 'Help']];
export function Top() {
  const path = usePathname(), [open, setOpen] = useState(false), me = useApi<{ signedIn: boolean }>('/auth/status'); useEffect(() => setOpen(false), [path]);
  const nav = LINKS.map(([h, t]) => <Link key={h} href={h} aria-current={path.startsWith(h) ? 'page' : undefined}>{t}</Link>);
  const account = me.data?.signedIn ? <Link className="btn primary sm" href="/app">My dashboard</Link> : <><Link className="btn quiet sm" href="/login">Sign in</Link><Link className="btn primary sm" href="/register">Create account</Link></>;
  return <header className="top"><div className="wrap"><Brand /><nav aria-label="Main">{nav}</nav><div className="row signin" style={{ flexWrap: 'nowrap', minHeight: 44 }}>{!me.loading && account}</div><button className="btn quiet burger" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}>{open ? <X aria-hidden /> : <Menu aria-hidden />}<span className="sr">Menu</span></button></div><nav id="menu" className="menu" data-open={open} aria-label="Menu">{open && <>{nav}<div className="row" style={{ paddingTop: 8 }}>{account}</div></>}</nav></header>;
}
export function Footer() { return <footer className="site"><div className="wrap stack"><nav aria-label="More pages"><Link href="/methodology">How checks work</Link><Link href="/help">Help</Link><Link href="/contact">Contact</Link><Link href="/pricing">Plans</Link><Link href="/blog">Articles</Link></nav><p className="small muted">Search-it reports what public sources say at the time of a check. It cannot promise that a website is safe or honest.</p></div></footer>; }
/** Counts one visit per page load, with the campaign source only. No cookie or identifier. */
export function Visit() { useEffect(() => { const p = new URLSearchParams(location.search).get('utm_source'); let ref = ''; try { ref = document.referrer ? new URL(document.referrer).hostname : ''; } catch { /* not a valid address */ } if (ref === location.hostname) return; const s = p ?? (/google\./.test(ref) ? 'google' : /bing\./.test(ref) ? 'bing' : /linkedin\./.test(ref) ? 'linkedin' : /(^|\.)(t\.co|x\.com)$/.test(ref) ? 'x' : /facebook\./.test(ref) ? 'facebook' : ref ? 'other' : 'direct'); void api('/metrics/visit', { body: { source: s.toLowerCase() } }).catch(() => undefined); }, []); return null; }
