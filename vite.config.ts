import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { APP_NAME } from './src/config';

const appName = (): Plugin => ({
  name: 'app-name',
  transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', APP_NAME),
});

// BASE_PATH (e.g. /codescout/) gives absolute manifest URLs, which iOS handles most reliably;
// without it the build uses relative paths and works from any sub-path.
const base = process.env.BASE_PATH ?? './';
const abs = base !== './';

export default defineConfig({
  base,
  plugins: [
    appName(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      manifest: {
        ...(abs ? { id: base } : {}),
        name: APP_NAME,
        short_name: APP_NAME,
        description: 'Просмотр кода и текстовых файлов',
        display: 'standalone',
        start_url: base,
        scope: base,
        background_color: '#121314',
        theme_color: '#191A1B',
        orientation: 'any',
        categories: ['developer', 'productivity'],
        icons: [
          { src: `${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
          { src: `${base}icons/icon-512.png`, sizes: '512x512', type: 'image/png' },
          { src: `${base}icons/icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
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
