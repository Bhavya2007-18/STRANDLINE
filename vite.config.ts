import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Gives each build its own offline cache name and file list, so the first visit is enough to play offline. */
const stampServiceWorker = (): Plugin => ({
  name: 'stamp-service-worker', apply: 'build',
  closeBundle() {
    const file = path.resolve(import.meta.dirname, 'dist/sw.js');
    if (!fs.existsSync(file)) return;
    const assets = fs.readdirSync(path.resolve(import.meta.dirname, 'dist/assets')).map((f) => `'./assets/${f}'`);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/__BUILD_HASH__/g, Date.now().toString(36)).replace('/*__BUILD_ASSETS__*/', `, ${assets.join(', ')}`));
  },
});

export default defineConfig({
  base: process.env.VITE_BASE_PATH || './', // relative, so the build runs from any folder
  plugins: [react(), stampServiceWorker()],
  build: {
    target: 'es2022', chunkSizeWarningLimit: 900,
    rollupOptions: { output: { manualChunks: (id) => (id.includes('node_modules/three') ? 'three' : id.includes('node_modules/react') ? 'react' : undefined) } },
  },
  server: { watch: { ignored: ['**/legacy/**'] } },
  optimizeDeps: { entries: ['index.html'] },
});
