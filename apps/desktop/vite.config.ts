import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
const at = (p: string) => resolve(import.meta.dirname, p);
// The desktop app runs the web workspace components. Only routing and the API client differ.
export default defineConfig({
  plugins: [react()], clearScreen: false, publicDir: at('../web/public'), server: { port: 1420, strictPort: true }, build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  resolve: { dedupe: ['react', 'react-dom'], alias: [{ find: /^@\/lib\/client$|^\.\/client$/, replacement: at('src/client.ts') }, { find: 'next/link', replacement: at('src/shims/link.tsx') }, { find: 'next/navigation', replacement: at('src/shims/navigation.ts') }, { find: /^@\//, replacement: at('../web') + '/' }] },
});
