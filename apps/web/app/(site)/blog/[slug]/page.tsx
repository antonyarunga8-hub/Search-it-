import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ArticleBody, type Article } from '@/components/article';
import { serverGet } from '@/lib/server';
type P = { params: Promise<{ slug: string }> };
const load = cache((slug: string) => serverGet<Article>(`/content/${encodeURIComponent(slug)}`));
export async function generateMetadata({ params }: P): Promise<Metadata> { const a = await load((await params).slug); return a ? { title: a.seoTitle ?? a.title, description: a.seoDescription ?? a.excerpt, openGraph: { title: a.title, description: a.excerpt, images: ['/og.jpg'], type: 'article' } } : {}; }
export default async function Page({ params }: P) { const a = await load((await params).slug); if (!a) notFound(); return <ArticleBody a={a} />; }
