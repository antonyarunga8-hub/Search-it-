import type { Metadata } from 'next';
import Link from 'next/link';
import { tryNormalize } from '@search-it/shared';
import { AddressField } from '@/components/address';
import { ReportView } from '@/components/report';
import { serverGet } from '@/lib/server';
type P = { params: Promise<{ domain: string }>; searchParams: Promise<{ check?: string }> };
const read = (raw: string) => { try { return tryNormalize(decodeURIComponent(raw)); } catch { return null; } };
export async function generateMetadata({ params }: P): Promise<Metadata> { const n = read((await params).domain); return { title: n ? `${n.unicode} report` : 'Report', robots: { index: false } }; }
export default async function Page({ params, searchParams }: P) {
  const n = read((await params).domain), auto = (await searchParams).check === '1';
  if (!n) return <div className="narrow page stack" style={{ paddingBlock: 40 }}><h1>That is not a web address we can check</h1><p>Use a public address such as example.com. Numeric addresses and names on private networks cannot be checked.</p><AddressField /><p><Link href="/help#spot-fake-address">How to read a web address</Link></p></div>;
  const initial = await serverGet<Parameters<typeof ReportView>[0]['initial'] & object>(`/reports/${n.hostname}`);
  return <div className="narrow" style={{ width: 'min(860px, 100% - 32px)', paddingBlock: '36px 72px' }}><ReportView key={n.hostname} domain={n.hostname} initial={initial} auto={auto || !initial} /></div>;
}
