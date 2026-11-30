declare const process: { env: Record<string, string | undefined> };
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // En GitHub Pages la web vive en /<repositorio>/ (BASE_PATH lo fija el workflow)
  base: process.env.BASE_PATH || '/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon-192.png', 'icons/icon-512.png'],
      manifest: {
        name: 'QuedApp',
        short_name: 'QuedApp',
        description: 'La nueva, sencilla e intuitiva forma de quedar con amig@s',
        lang: 'es',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#FFF8F1',
        theme_color: '#FFF8F1',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        runtimeCaching: [
          { urlPattern: ({ url }) => url.pathname.startsWith('/rest/v1/'), handler: 'NetworkFirst', options: { cacheName: 'api', networkTimeoutSeconds: 4 } },
        ],
      },
    }),
  ],
});
