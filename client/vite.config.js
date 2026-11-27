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
      includeAssets: ['apple-touch-icon.png', 'icons/*.png', 'offline.html', 'diksha-sw-ext.js'],
      workbox: {
        cleanupOutdatedCaches: true,
        importScripts: ['/diksha-sw-ext.js'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        runtimeCaching: [
          // API responses are personal, per-caller data — dashboards, branches, subscriptions and STUDENT RECORDS (about minors). The API answers
          // `Cache-Control: no-store`, which Workbox does NOT honour. So the service worker never stores or replays an API response, whatever
          // host the API lives on: this rule is first, and the first match wins (the generic rule below is kept only for compatibility).
          {
            urlPattern: ({ url }) => url.pathname === '/api' || url.pathname.startsWith('/api/'),
            handler: 'NetworkOnly',
          },
          {
            urlPattern: /^https:\/\/api\./,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'api-cache',
              expiration: {
                maxEntries: 100,
                maxAgeSeconds: 60 * 60 * 24, // 24 hours
              },
            },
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
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-query': ['@tanstack/react-query', 'zustand', 'axios'],
          'vendor-charts': ['recharts'],
        },
      },
    },
  },
});
