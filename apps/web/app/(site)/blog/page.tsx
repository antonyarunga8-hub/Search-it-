import Link from 'next/link';
import { serverGet } from '@/lib/server';
export const metadata = { title: 'Articles' };
interface Post { id: string; slug: string; title: string; excerpt: string; publishedAt: string; category: { name: string } | null }
export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const page = Math.max(1, Number((await searchParams).page) || 1), d = await serverGet<{ total: number; items: Post[] }>(`/content?page=${page}`);
  return <div className="narrow stack loose" style={{ paddingBlock: '36px 72px' }}><div className="stack tight"><h1>Articles</h1><p className="muted">Practical advice on judging websites, links and messages.</p></div>{d?.items.length ? d.items.map((p) => <article key={p.id} className="stack tight"><h2><Link href={`/blog/${p.slug}`}>{p.title}</Link></h2><p>{p.excerpt}</p><p className="small muted">{new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' }).format(new Date(p.publishedAt))}</p></article>) : <div className="empty"><h3>No articles are published yet</h3></div>}{d && d.total > page * 12 && <Link className="btn" href={`/blog?page=${page + 1}`}>Older articles</Link>}</div>;
}
