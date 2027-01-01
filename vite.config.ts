import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Keeps the production Firestick / Android WebView dist/ bundle lean by removing
 * raw multi-megabyte workspace originals (replaced by compressed WebP & inline SVGs).
 */
function pruneRawArtworkFromDist(): Plugin {
  return {
    name: 'breezy-prune-raw-artwork',
    apply: 'build',
    closeBundle() {
      const rawDir = path.resolve(process.cwd(), 'dist', 'assets', 'aistudio');
      if (fs.existsSync(rawDir)) {
        fs.rmSync(rawDir, { recursive: true, force: true });
      }
      const legacyPng = path.resolve(process.cwd(), 'dist', 'breezy-mark-192.png');
      if (fs.existsSync(legacyPng)) {
        fs.rmSync(legacyPng, { force: true });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pruneRawArtworkFromDist()],
  esbuild: {
    drop: ['debugger'],
    pure: ['console.debug'],
  },
  build: {
    target: 'es2020',
    minify: 'esbuild',
    sourcemap: false,
    cssCodeSplit: true,
    assetsInlineLimit: 4096,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/hls.js')) return 'vendor-hls';
          if (id.includes('node_modules/lucide-react')) return 'vendor-icons';
          if (id.includes('node_modules/react')) return 'vendor-react';
          return undefined;
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
});
