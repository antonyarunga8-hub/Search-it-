import '@fontsource-variable/atkinson-hyperlegible-next/index.css';
import '@fontsource-variable/atkinson-hyperlegible-mono/index.css';
import '@/app/globals.css';
import { lazy, StrictMode, Suspense, useEffect, useState, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { isTauri } from '@tauri-apps/api/core';
import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';
import { tryNormalize } from '@search-it/shared';
import { AddressField } from '@/components/address';
import { Assistant } from '@/components/assistant';
import { Forgot, Login, Register } from '@/components/auth';
import { ReportView } from '@/components/report';
import { Shell } from '@/components/shell';
import { Loading } from '@/components/ui';
import { api } from './client';
import { usePathname, useSearchParams } from './shims/navigation';
import Help from '@/app/(site)/help/page';
import Method from '@/app/(site)/methodology/page';

const page = (f: () => Promise<{ default: ComponentType }>) => lazy(f);
const PAGES: Record<string, ComponentType> = {
  '/app': page(() => import('@/app/app/page')),
  '/app/history': page(() => import('@/app/app/history/page')),
  '/app/monitors': page(() => import('@/app/app/monitors/page')),
  '/app/alerts': page(() => import('@/app/app/alerts/page')),
  '/app/domains': page(() => import('@/app/app/domains/page')),
  '/app/business': page(() => import('@/app/app/business/page')),
  '/app/billing': page(() => import('@/app/app/billing/page')),
  '/app/support': page(() => import('@/app/app/support/page')),
  '/app/settings': page(() => import('@/app/app/settings/page')),
  '/admin': page(() => import('@/app/admin/page')),
  '/admin/users': page(() => import('@/app/admin/users/page')),
  '/admin/reviews': page(() => import('@/app/admin/reviews/page')),
  '/admin/monitoring': page(() => import('@/app/admin/monitoring/page')),
  '/admin/crm': page(() => import('@/app/admin/crm/page')),
  '/admin/cms': page(() => import('@/app/admin/cms/page')),
  '/admin/marketing': page(() => import('@/app/admin/marketing/page')),
  '/admin/billing': page(() => import('@/app/admin/billing/page')),
  '/admin/analytics': page(() => import('@/app/admin/analytics/page')),
  '/admin/ai': page(() => import('@/app/admin/ai/page')),
  '/admin/security': page(() => import('@/app/admin/security/page')),
  '/admin/audit': page(() => import('@/app/admin/audit/page')),
  '/admin/system': page(() => import('@/app/admin/system/page')),
  '/app/assistant': () => <div className="stack loose" style={{ maxWidth: 720 }}><h1>Assistant</h1><Assistant /></div>,
  '/search': page(() => import('@/app/(site)/search/page')), '/directory': page(() => import('@/app/(site)/directory/page')), '/contact': page(() => import('@/app/(site)/contact/page')),
  '/help': Help, '/methodology': Method, '/login': Login, '/register': Register, '/forgot': Forgot, '/assistant': () => <div className="narrow page stack"><h1>Assistant</h1><Assistant /></div>,
};
const Contact = page(() => import('@/app/admin/crm/[id]/page')), Content = page(() => import('@/app/admin/cms/[id]/page'));

function Report({ raw }: { raw: string }) {
  const n = tryNormalize(decodeURIComponent(raw)), auto = useSearchParams().get('check') === '1', [first, setFirst] = useState<Parameters<typeof ReportView>[0]['initial'] | undefined>(undefined), host = n?.hostname;
  useEffect(() => { setFirst(undefined); if (host) api<never>(`/reports/${host}`).then(setFirst, () => setFirst(null)); }, [host]);
  if (!host) return <div className="stack"><h1>That is not a web address we can check</h1><AddressField /></div>;
  return first === undefined ? <Loading /> : <ReportView key={host} domain={host} initial={first} auto={auto || !first} />;
}
/** Shows a system notification when new account messages arrive while the app is open. */
function useNotices() { useEffect(() => { if (!isTauri()) return; let last = Date.now(); const t = setInterval(async () => { const l = await api<{ title: string; body: string; createdAt: string }[]>('/my/notifications').catch(() => []); const fresh = l.filter((x) => +new Date(x.createdAt) > last); if (!fresh.length) return; last = Date.now(); if ((await isPermissionGranted()) || (await requestPermission()) === 'granted') sendNotification({ title: fresh[0]!.title, body: fresh[0]!.body }); }, 120_000); return () => clearInterval(t); }, []); }
function Bar() { return <header className="top"><div className="wrap"><a className="brand" href="/app"><img src="/icon.svg" alt="" width={32} height={32} />Search-it</a><nav aria-label="Main"><a href="/search">Search</a><a href="/directory">Directory</a><a href="/help">Help</a></nav><div className="row signin"><a className="btn sm" href="/app">My dashboard</a></div></div></header>; }
function App() {
  useNotices(); const path = usePathname().replace(/\/$/, '') || '/app', report = /^\/report\/([^/]+)$/.exec(path);
  const Page = PAGES[path] ?? (/^\/admin\/crm\/[^/]+$/.test(path) ? Contact : /^\/admin\/cms\/[^/]+$/.test(path) ? Content : null);
  const body = report ? <div style={{ maxWidth: 860 }}><Report raw={report[1]!} /></div> : Page ? <Page /> : <div className="stack"><h1>That page is not here</h1><a href="/app">Go to my dashboard</a></div>;
  const inner = <Suspense fallback={<Loading />}>{body}</Suspense>;
  // Signed-in areas keep their sidebar. Reports open inside it too, so the app never loses its frame.
  if (path.startsWith('/admin')) return <Shell key="admin" area="admin">{inner}</Shell>;
  if (path.startsWith('/app') || report) return <Shell key="app" area="app">{inner}</Shell>;
  return <><Bar /><main id="main">{inner}</main></>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
