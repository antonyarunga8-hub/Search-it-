import type { NextConfig } from 'next';
import { resolve } from 'node:path';

const api = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000';
const config: NextConfig = {
  poweredByHeader: false, output: 'standalone', outputFileTracingRoot: resolve(import.meta.dirname, '../..'), turbopack: { root: resolve(import.meta.dirname, '../..') },
  // One origin for pages and API keeps the session cookie first-party.
  rewrites: async () => [{ source: '/api/:path*', destination: `${api}/api/:path*` }],
  experimental: { proxyTimeout: 120_000 },
  headers: async () => [{ source: '/:path*', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }, { key: 'X-Frame-Options', value: 'DENY' }, { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' }, { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }] }],
};
export default config;
