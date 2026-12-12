import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'client',
  // Relative base so the build works from any sub-path (e.g. GitHub Pages /wickfall/).
  base: './',
  resolve: {
    alias: { '@shared': fileURLToPath(new URL('./shared', import.meta.url)) },
  },
  server: {
    // Listen on the local network so a Chromebook on the same Wi-Fi can open the dev server.
    host: true,
    port: 5173,
  },
  preview: { host: true, port: 4173 },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    sourcemap: true,
    // Three.js alone is ~550 KB minified (~140 KB gzipped). Our real budget is 3 MB gzipped to menu.
    chunkSizeWarningLimit: 800,
  },
});
