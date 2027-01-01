import { useMemo, useSyncExternalStore } from 'react';
import { openExternal } from '../client';
const subs = new Set<() => void>(), tell = () => subs.forEach((f) => f());
window.addEventListener('popstate', tell);
export function go(href: string, replace = false) { history[replace ? 'replaceState' : 'pushState'](null, '', href); tell(); if (!href.includes('#')) window.scrollTo(0, 0); else setTimeout(() => document.getElementById(href.split('#')[1]!)?.scrollIntoView(), 50); }
document.addEventListener('click', (e) => {
  const a = (e.target as Element | null)?.closest?.('a'); if (!a || e.defaultPrevented || a.hasAttribute('download')) return; const u = new URL(a.href, location.href);
  if (u.origin !== location.origin) { e.preventDefault(); if (u.protocol === 'https:' || u.protocol === 'http:') openExternal(u.href); return; }
  if (u.pathname === location.pathname && u.hash) return; e.preventDefault(); go(u.pathname + u.search + u.hash);
});
const on = (f: () => void) => { subs.add(f); return () => subs.delete(f); };
const url = () => useSyncExternalStore(on, () => location.pathname + location.search);
export const usePathname = () => url().split('?')[0]!;
export function useSearchParams() { const u = url(); return useMemo(() => new URLSearchParams(u.split('?')[1] ?? ''), [u]); }
const router = { push: (h: string) => go(h), replace: (h: string) => go(h, true) };
export const useRouter = () => router;
export function useParams<T>() { const p = usePathname().split('/').filter(Boolean); return { id: decodeURIComponent(p.at(-1) ?? '') } as T; }
