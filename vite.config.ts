/**
 * Vite build and dev-server configuration for GeneVenn 2.0.
 *
 * Key invariants:
 * - `base: './'` emits relative asset paths so the static `dist/` bundle works
 *   identically at root (`https://genevenn.github.io/`), under a project subpath
 *   (`https://<org>.github.io/<repo>/`), or from any local static file server.
 * - `cli/` and `mcp/` are built separately with esbuild and never imported here,
 *   keeping Node-only dependencies out of the browser bundle.
 */
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  return {
    // Relative asset URLs keep GitHub Pages root, subpath, and offline static servers working identically.
    base: './',
    build: {
      // Omit the legacy modulepreload polyfill so the static dist/ bundle contains zero Fetch API calls under connect-src 'none'.
      modulePreload: {
        polyfill: false,
      },
    },
    plugins: [react(), tailwindcss()],
    // Pre-bundle React and CJS libraries upfront so lazy discovery cannot split React instances when HMR is off.
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'lucide-react',
        'lz-string',
        'papaparse',
        'xlsx',
      ],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(ROOT_DIR, '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      // Support disabling HMR and file watching in headless or containerized dev environments via DISABLE_HMR=true.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
