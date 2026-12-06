import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { APP_NAME } from './src/config';

const appName = (): Plugin => ({
  name: 'app-name',
  transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', APP_NAME),
});

export default defineConfig({
  base: './', // relative: works from a sub-path (GitHub Pages) and the root
  plugins: [
    appName(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      manifest: {
        id: './',
        name: APP_NAME,
        short_name: APP_NAME,
        description: 'Просмотр кода и текстовых файлов',
        display: 'standalone',
        start_url: './',
        scope: './',
        background_color: '#121314',
        theme_color: '#191A1B',
        orientation: 'any',
        categories: ['developer', 'productivity'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,wasm,svg,png,webmanifest}'],
        globIgnores: ['splash/**'], // launch images are fetched by iOS itself at install time
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
      },
    }),
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  worker: { format: 'es' },
});
