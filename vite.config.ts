import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig({
  server: {host: true},
  build: {rollupOptions: {output: {
    manualChunks(id) {
      if (id.includes('/src/data/grammar-')) return 'grammar-content';
    },
  }}},
  plugins: [VitePWA({
    registerType: 'autoUpdate',
    includeAssets: ['icon.svg'],
    manifest: {
      name: 'Kotoba SRS — JLPT reading & writing', short_name: 'Kotoba',
      theme_color: '#b23a48', background_color: '#faf7f2', display: 'standalone',
      icons: [{src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable'}],
    },
    workbox: {
      globPatterns: ['**/*.{js,css,html,svg,json}'],
      globIgnores: ['kanji/**'],
      maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      runtimeCaching: [{
        urlPattern: /\/kanji\/[0-9a-f]{5}\.json$/,
        handler: 'CacheFirst',
        options: {cacheName: 'kanji-strokes', expiration: {maxEntries: 7000}},
      }],
    },
  })],
});
