'use client';
import Link from 'next/link';
import { AddressField } from '@/components/address';
import { useMe } from '@/components/shell';
import { Empty, Loaded, Note, Risk, Table } from '@/components/ui';
import { useApi, when } from '@/lib/api';
interface O { plan: string; usedToday: number; checksPerDay: number; monitors: number; monitorLimit: number; unreadAlerts: number; recent: { id: string; risk: string; completedAt: string; domain: { name: string } }[]; attention: { name: string; risk: string; lastCheckedAt: string }[] }
export default function Dashboard() {
  const { me } = useMe(), q = useApi<O>('/my/overview');
  return <div className="stack loose"><div className="stack"><h1>Hello, {me.name.split(' ')[0]}</h1><AddressField /></div>{me.permissions.length > 0 && !me.mfaEnabled && <Note tone="warn">Your account has a staff role. <Link href="/app/settings#security">Turn on two-step verification</Link> to use the staff area.</Note>}
    <Loaded q={q}>{(o) => <><dl className="figures" style={{ margin: 0 }}><div><dt>Checks used today</dt><dd>{o.usedToday} of {o.checksPerDay}</dd></div><div><dt>Domains monitored</dt><dd><Link href="/app/monitors">{o.monitors} of {o.monitorLimit}</Link></dd></div><div><dt>Unread alerts</dt><dd><Link href="/app/alerts">{o.unreadAlerts}</Link></dd></div><div><dt>Plan</dt><dd><Link href="/app/billing">{o.plan.charAt(0) + o.plan.slice(1).toLowerCase()}</Link></dd></div></dl>
      {o.attention.length > 0 && <section className="stack"><h2>Needs your attention</h2><Table caption="Monitored domains with warnings" rows={o.attention} empty={null} cols={[{ head: 'Domain', cell: (r) => <Link className="mono" href={`/report/${r.name}`}>{r.name}</Link> }, { head: 'Result', cell: (r) => <Risk level={r.risk} /> }, { head: 'Checked', cell: (r) => when(r.lastCheckedAt) }]} /></section>}
      <section className="stack"><h2>Recent checks</h2><Table caption="Recent checks" rows={o.recent} empty={<Empty title="You have not checked anything yet"><p>Paste an address above to get your first report.</p></Empty>} cols={[{ head: 'Domain', cell: (r) => <Link className="mono" href={`/report/${r.domain.name}`}>{r.domain.name}</Link> }, { head: 'Result', cell: (r) => <Risk level={r.risk} /> }, { head: 'Checked', cell: (r) => when(r.completedAt) }]} /></section></>}</Loaded></div>;
}
