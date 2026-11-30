import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { VitePWA } from 'vite-plugin-pwa';
import theme from './src/data/theme.json';

export default defineConfig({
  plugins: [
    vue(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      manifest: {
        name: 'ZTab',
        short_name: 'ZTab',
        description: '汇集学术检索、科研工具与日常生活网址的浏览器主页。',
        lang: 'zh-CN',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#83bdd3',
        background_color: '#83bdd3',
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/pwa-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Data files change every hour and are cached at runtime, so the precache list stays
        // the same between data-only deploys and open pages are not asked to update.
        // Manifest icons are added by the plugin.
        globPatterns: ['*.{html,js,svg}', 'assets/*.{js,css}', theme.wallpaper.slice(1)],
        // A new version takes over open tabs right away. Tabs that still run the old
        // version reload when a removed script file fails to load (see src/main.ts).
        skipWaiting: true,
        clientsClaim: true,
        navigateFallbackDenylist: [/^\/assets\//, /^\/data\//],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && url.pathname.startsWith('/assets/reference/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'ztab-images',
              expiration: { maxEntries: 400, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/data/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'ztab-data',
              networkTimeoutSeconds: 3,
              expiration: { maxEntries: 10 },
            },
          },
        ],
      },
    }),
  ],
  server: { port: 5173 },
  build: {
    rollupOptions: { output: { manualChunks: { vue: ['vue'] } } },
  },
});
