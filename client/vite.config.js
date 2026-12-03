// client/vite.config.js
// Vite + React + PWA configuration

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      manifest: false, // Single authoritative manifest served from client/public/manifest.json
      includeAssets: ['apple-touch-icon.png', 'icons/*.png', 'offline.html', 'diksha-sw-ext.js', 'appearance.js', 'manifest.json'],
      workbox: {
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        importScripts: ['/diksha-sw-ext.js'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        runtimeCaching: [
          // API responses are personal, per-caller data — dashboards, branches, subscriptions and STUDENT RECORDS (about minors). The API answers
          // `Cache-Control: no-store`, which Workbox does NOT honour. So the service worker never stores or replays an API response, whatever
          // host the API lives on. Offline PDFs use the account-scoped service-worker path instead.
          {
            urlPattern: ({ url }) => url.pathname === '/api' || url.pathname.startsWith('/api/'),
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
  build: {
    manifest: true,
    outDir: 'dist',
    sourcemap: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react-runtime', test: /[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
            { name: 'client-data', test: /[\\/]node_modules[\\/](@tanstack|axios|zustand)[\\/]/ },
          ],
        },
      },
    },
  },
});
