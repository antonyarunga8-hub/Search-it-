import type { MetadataRoute } from 'next';
/** Lets people add the website to a home screen with its own icon. It still needs a connection. */
export default function manifest(): MetadataRoute.Manifest {
  return { name: 'Search-it', short_name: 'Search-it', description: 'See who is really behind a web address before you trust it.', start_url: '/', display: 'standalone', background_color: '#f3f6f8', theme_color: '#123a6b',
    icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] };
}
