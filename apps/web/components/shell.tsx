'use client';
import { Bell, Bot, Briefcase, CalendarDays, ChartColumn, CreditCard, FileText, Gauge, Globe, History, LayoutDashboard, LifeBuoy, LogOut, Menu, Radar, ScrollText, Settings, ShieldCheck, Users, X, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Permission } from '@search-it/contracts';
import { api, useApi, type Me } from '@/lib/api';
import { Brand } from './site';
import { ConfirmProvider, Loading, Problem } from './ui';

type Item = [string, string, LucideIcon, Permission?];
const USER: Item[] = [['/app', 'Dashboard', LayoutDashboard], ['/app/history', 'My checks', History], ['/app/monitors', 'Monitoring', Radar], ['/app/alerts', 'Alerts', Bell], ['/app/domains', 'My domains', Globe], ['/app/assistant', 'Assistant', Bot], ['/app/business', 'Business tools', Briefcase], ['/app/billing', 'Billing', CreditCard], ['/app/support', 'Support', LifeBuoy], ['/app/settings', 'Settings', Settings]];
export const ADMIN: Item[] = [['/admin', 'Overview', Gauge, 'system.read'], ['/admin/users', 'Accounts', Users, 'users.read'], ['/admin/reviews', 'Reviews', ShieldCheck, 'verification.manage'], ['/admin/monitoring', 'Monitoring', Radar, 'monitoring.read'], ['/admin/crm', 'CRM', Briefcase, 'crm.read'], ['/admin/cms', 'Content', FileText, 'cms.read'], ['/admin/marketing', 'Marketing', CalendarDays, 'marketing.read'], ['/admin/billing', 'Billing', CreditCard, 'billing.read'], ['/admin/analytics', 'Analytics', ChartColumn, 'analytics.read'], ['/admin/ai', 'AI drafts', Bot, 'ai.admin'], ['/admin/security', 'Security', ShieldCheck, 'security.read'], ['/admin/audit', 'Audit log', ScrollText, 'audit.read'], ['/admin/system', 'System', Settings, 'system.read']];
const Ctx = createContext<{ me: Me; reload: () => void } | null>(null);
export const useMe = () => useContext(Ctx)!;
export const useCan = () => { const { me } = useMe(); return (p: Permission) => me.permissions.includes(p); };
export function Shell({ area, children }: { area: 'app' | 'admin'; children: ReactNode }) {
  const q = useApi<Me>('/auth/me'), path = usePathname(), [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => { if (q.error?.status === 401) location.assign(`/login?next=${encodeURIComponent(path)}`); }, [q.error, path]);
  if (!q.data) return <main id="main" className="narrow page">{q.error && q.error.status !== 401 ? <Problem error={q.error} retry={q.reload} /> : <Loading />}</main>;
  const me = q.data, staff = ADMIN.filter((i) => me.permissions.includes(i[3]!)), items = area === 'admin' ? staff : USER, base = '/' + area;
  const here = (h: string) => (h === base ? path === h : path.startsWith(h));
  if (area === 'admin' && (!staff.length || !me.mfaSession)) return <main id="main" className="narrow page stack"><h1>{staff.length ? 'Two-step verification is needed' : 'This area is for staff'}</h1><p>{!staff.length ? 'Your account does not have a staff role.' : me.mfaEnabled ? 'Sign out, then sign in again with a code from your authenticator app.' : 'Staff accounts must use an authenticator app before opening this area.'}</p><div><Link className="btn primary" href={staff.length ? '/app/settings#security' : '/app'}>{staff.length ? 'Open security settings' : 'Go to my dashboard'}</Link></div></main>;
  const need = area === 'admin' ? ADMIN.filter((i) => here(i[0])).at(-1)?.[3] : undefined, denied = need && !me.permissions.includes(need);
  return <Ctx.Provider value={{ me, reload: q.reload }}><ConfirmProvider><div className={`frame ${area}`}>
    <div className="topbar"><Brand href={base} /><button className="btn quiet" aria-expanded={open} onClick={() => setOpen(true)}><Menu aria-hidden /><span className="sr">Open menu</span></button></div>
    <nav className="side" data-open={open} aria-label={area === 'admin' ? 'Administration' : 'My account'}><div className="row between"><Brand href={base} />{open && <button className="btn quiet" onClick={() => setOpen(false)}><X aria-hidden /><span className="sr">Close menu</span></button>}</div>{items.map(([h, t, I]) => <Link key={h} className="item" href={h} aria-current={here(h) ? 'page' : undefined}><I size={19} aria-hidden />{t}{h === '/app/alerts' && me.unread > 0 && <span className="count">{me.unread}<span className="sr"> unread</span></span>}</Link>)}
      <div className="push stack tight"><Link className="item" href={area === 'admin' ? '/app' : staff.length ? staff[0]![0] : '/'}>{area === 'admin' ? 'My own account' : staff.length ? 'Staff area' : 'Check a website'}</Link><button className="item" onClick={() => api('/auth/logout', { method: 'POST' }).finally(() => location.assign('/'))}><LogOut size={19} aria-hidden />Sign out</button></div></nav>
    <main id="main" className="content">{denied ? <div className="stack"><h1>Your role does not include this page</h1><p>Ask an administrator if you need access.</p></div> : children}</main></div></ConfirmProvider></Ctx.Provider>;
}
