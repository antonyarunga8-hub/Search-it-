import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import '@fontsource-variable/atkinson-hyperlegible-next/index.css';
import '@fontsource-variable/atkinson-hyperlegible-mono/index.css';
import './globals.css';

// A fresh script nonce is needed on every response, so pages render per request.
export const dynamic = 'force-dynamic';
const SHARE = [{ url: '/og.jpg', width: 1200, height: 630, alt: 'Search-it. See who is really behind a web address before you trust it.' }];
export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? 'http://localhost:3000'),
  title: { default: 'Search-it: check a website before you trust it', template: '%s | Search-it' },
  description: 'Paste a web address and see who registered it, whether the connection is protected, whether it imitates a known brand and what security services say.',
  applicationName: 'Search-it', manifest: '/manifest.webmanifest',
  icons: { icon: [{ url: '/favicon.ico', sizes: '48x48' }, { url: '/icon.svg', type: 'image/svg+xml' }], apple: '/icons/apple-touch-icon.png' },
  openGraph: { siteName: 'Search-it', type: 'website', images: SHARE }, twitter: { card: 'summary_large_image', images: SHARE },
};
export const viewport: Viewport = { themeColor: [{ media: '(prefers-color-scheme: light)', color: '#ffffff' }, { media: '(prefers-color-scheme: dark)', color: '#142030' }] };
export default async function Root({ children }: { children: React.ReactNode }) { const nonce = (await headers()).get('x-nonce') ?? undefined; return <html lang="en" suppressHydrationWarning><head><script src="/theme.js" nonce={nonce} suppressHydrationWarning /></head><body><a className="skip" href="#main">Skip to content</a>{children}</body></html>; }
