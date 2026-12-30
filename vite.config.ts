import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { VitePWA } from 'vite-plugin-pwa';
import theme from './src/data/theme.json';
import type { Feeds, Weather } from './src/live';

const offlineEntry = 'index.html?offline';

export default defineConfig({
  plugins: [
    vue(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'inline',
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
        // Keep the HTML paired with its precached chunks for offline use only.
        // A precache entry named index.html would also intercept online visits to /.
        globPatterns: [
          '*.{html,js,svg}',
          'assets/*.{js,css}',
          ...Object.values(theme).filter((src) => src.startsWith('/assets/')).map((src) => src.slice(1)),
        ],
        manifestTransforms: [
          (entries) => ({
            manifest: entries.map((entry) =>
              entry.url === 'index.html' ? { ...entry, url: offlineEntry } : entry,
            ),
          }),
        ],
        skipWaiting: true,
        clientsClaim: true,
        navigateFallback: null,
        runtimeCaching: [
          {
            urlPattern: ({ request, sameOrigin, url }) =>
              sameOrigin &&
              request.mode === 'navigate' &&
              !url.pathname.startsWith('/assets/') &&
              !url.pathname.startsWith('/data/'),
            handler: 'NetworkOnly',
            options: {
              // Workbox ignores fetchOptions on navigations. Revalidate even if the
              // browser stored the page before the server sent Cache-Control.
              plugins: [{
                requestWillFetch: async ({ request }) => new Request(request, { cache: 'no-cache' }),
              }],
              precacheFallback: { fallbackURL: offlineEntry },
            },
          },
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
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && url.pathname === '/data/announcements.json',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'ztab-announcements',
              networkTimeoutSeconds: 3,
              expiration: { maxEntries: 2 },
              plugins: [
                {
                  requestWillFetch: async ({ request }) =>
                    new Request(request, { cache: 'no-cache' }),
                  fetchDidSucceed: async ({ response }) => {
                    if (!response.ok) throw new Error('Announcements unavailable');
                    const data = await response.clone().json();
                    if (data?.version !== 1 || !Array.isArray(data.items)) throw new Error('Invalid announcements');
                    return response;
                  },
                },
              ],
            },
          },
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && ['/data/feeds.json', '/data/weather.json'].includes(url.pathname),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'ztab-data',
              networkTimeoutSeconds: 3,
              expiration: { maxEntries: 10 },
              plugins: [{
                requestWillFetch: async ({ request }) => new Request(request, { cache: 'no-cache' }),
                fetchDidSucceed: async ({ request, response }) => {
                  if (!response.ok) throw new Error('Live data unavailable');
                  const data: Partial<Weather & Feeds> = await response.clone().json();
                  const valid = new URL(request.url).pathname === '/data/weather.json'
                    ? Array.isArray(data?.cities) && data.cities.some((city) =>
                        typeof city?.id === 'string' && /^\d{9}$/.test(city.id) &&
                        typeof city.name === 'string' && typeof city.province === 'string' &&
                        [city.current?.temp, city.current?.humidity, city.current?.code].every(Number.isFinite) &&
                        (city.current.pm25 === undefined || Number.isFinite(city.current.pm25)) &&
                        Array.isArray(city.daily) && city.daily.length && city.daily.every((day) =>
                          /^\d{4}-\d{2}-\d{2}$/.test(day?.date) && [day.code, day.max, day.min].every(Number.isFinite),
                        ),
                      )
                    : Object.values(data?.channels ?? {}).some((channel) =>
                        Array.isArray(channel?.items) && Number.isFinite(Date.parse(channel.updatedAt)) &&
                        channel.items.some((item) => typeof item?.title === 'string' && item.title.trim() && /^https?:\/\//i.test(item.url)),
                      );
                  if (!valid || !Number.isFinite(Date.parse(data.updatedAt ?? ''))) throw new Error('Invalid live data');
                  return response;
                },
              }],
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
