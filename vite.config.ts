import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      filename: 'sw.js',
      strategies: 'generateSW',
      injectRegister: false,
      registerType: 'prompt',
      scope: './',
      includeManifestIcons: false,
      manifest: {
        id: './',
        name: 'FocusFlow',
        short_name: 'FocusFlow',
        description: 'Quản lý công việc và thời gian tập trung.',
        lang: 'vi',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#0b0b0f',
        background_color: '#0b0b0f',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: 'icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{html,js,css,png,svg,woff2,webmanifest}'],
        navigateFallback: 'index.html',
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        // A waiting update must not interrupt the active timer or replace an open document.
        skipWaiting: false,
        clientsClaim: false,
      },
    }),
  ],
  build: {
    // iPhone XS Max has iOS 18 support. Do not depend on newer device-only APIs.
    target: ['safari18', 'chrome120'],
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/tests/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
