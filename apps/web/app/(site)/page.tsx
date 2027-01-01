import Link from 'next/link';
import { Building2, Fingerprint, Globe, ShieldAlert } from 'lucide-react';
import { AddressField } from '@/components/address';
import { serverGet } from '@/lib/server';

const CHECKS = [
  { icon: ShieldAlert, t: 'Reputation', d: 'We ask security services whether they list the site for phishing or malware, and name each one that answered.' },
  { icon: Fingerprint, t: 'Identity', d: 'We compare the name with well-known brands, including swapped letters and characters from other alphabets.' },
  { icon: Building2, t: 'Registration', d: 'We read the official registry record: when the domain was registered, through whom and when it expires.' },
  { icon: Globe, t: 'Technical', d: 'We check where the address leads, whether the certificate is valid and whether its email can be forged.' },
];
export default async function Home() {
  const posts = await serverGet<{ items: { slug: string; title: string; excerpt: string }[] }>('/content').catch(() => null);
  return <div className="page stack" style={{ gap: 72, paddingBlock: '56px 80px' }}>
    <section className="wrap"><div className="stack" style={{ gap: 20, maxWidth: 780 }}><h1 style={{ fontSize: 'clamp(2.25rem, 1.4rem + 3.6vw, 3.75rem)' }}>See who is really behind a web address</h1><p style={{ fontSize: '1.1875rem' }}>Paste a link before you pay, sign in or share your details. You get the evidence, where it came from and what could not be checked.</p><AddressField /></div></section>
    <section className="wrap stack loose"><h2>Every check looks at four things</h2><div className="cols" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(230px, 100%), 1fr))' }}>{CHECKS.map(({ icon: I, t, d }) => <div key={t} className="stack tight"><I size={28} color="var(--brand)" aria-hidden /><h3>{t}</h3><p className="muted">{d}</p></div>)}</div><p><Link href="/methodology">Read how each check works and where it can be wrong</Link></p></section>
    <section className="wrap"><div className="sheet" style={{ padding: 'clamp(20px, 4vw, 40px)' }}><div className="cols" style={{ gap: 40 }}><div className="stack"><h2>A padlock is not a promise</h2><p>A scam site can have a valid certificate, a tidy design and a working checkout. So we never label a site as safe. We tell you what we found, and we say so plainly when a source did not answer.</p></div><div className="stack"><h2>Keep watch on your own name</h2><p>Monitor your domains and the ones you depend on. We check them again on a schedule and tell you when a certificate is about to expire, name servers change or a warning appears.</p><div><Link className="btn primary" href="/register">Create a free account</Link></div></div></div></div></section>
    {!!posts?.items.length && <section className="wrap stack"><h2>From our articles</h2><div className="cols">{posts.items.slice(0, 3).map((p) => <article key={p.slug} className="stack tight"><h3><Link href={`/blog/${p.slug}`}>{p.title}</Link></h3><p className="muted">{p.excerpt}</p></article>)}</div></section>}
  </div>;
}
