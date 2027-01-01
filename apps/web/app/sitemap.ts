import type { MetadataRoute } from 'next';
import { serverGet } from '@/lib/server';
export const dynamic = 'force-dynamic';
export default async function sitemap(): Promise<MetadataRoute.Sitemap> { const base = process.env.APP_URL ?? 'http://localhost:3000'; const posts = await serverGet<{ items: { slug: string; publishedAt: string }[] }>('/content').catch(() => null); return [...['', '/search', '/directory', '/assistant', '/pricing', '/blog', '/help', '/methodology', '/contact'].map((p) => ({ url: base + p })), ...(posts?.items ?? []).map((p) => ({ url: `${base}/blog/${p.slug}`, lastModified: p.publishedAt }))]; }
