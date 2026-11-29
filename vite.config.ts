import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * Build strategy:
 * - Default (`npm run build`, used by GitHub Pages & web hosting):
 *   Standard multi-asset hashed bundle with `base: './'` so subpath hosting
 *   works cleanly, images load lazily/progressively and get immutable browser
 *   caching, and initial HTML/JS first-paint is fast on mobile networks.
 * - Offline standalone mode (`VITE_SINGLE_FILE=true npm run build` / `npm run build:offline`):
 *   Inlines all JS/CSS/images into a single self-contained `dist/index.html`.
 */
const isSingleFileBuild = process.env.VITE_SINGLE_FILE === 'true';

export default defineConfig({
  base: './',
  plugins: isSingleFileBuild
    ? [react(), tailwindcss(), viteSingleFile()]
    : [react(), tailwindcss()],
  server: {
    port: 3000,
    host: '0.0.0.0',
  },
  build: isSingleFileBuild
    ? {
        assetsInlineLimit: 100_000_000,
        chunkSizeWarningLimit: 20_000,
      }
    : {
        assetsInlineLimit: 4096,
        cssCodeSplit: true,
        sourcemap: false,
        chunkSizeWarningLimit: 1500,
        rollupOptions: {
          output: {
            manualChunks(id) {
              if (id.includes('node_modules')) {
                if (id.includes('lucide-react')) return 'vendor-icons';
                if (id.includes('react') || id.includes('scheduler')) return 'vendor-react';
                return 'vendor';
              }
            },
            assetFileNames: 'assets/[name]-[hash][extname]',
            chunkFileNames: 'assets/[name]-[hash].js',
            entryFileNames: 'assets/[name]-[hash].js',
          },
        },
      },
});
