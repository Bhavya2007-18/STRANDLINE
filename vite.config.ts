import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  const buildHash = crypto
    .createHash('sha1')
    .update(`${Date.now()}-${process.env.VITE_BASE_PATH || './'}`)
    .digest('hex')
    .slice(0, 10);

  return {
    // Relative base by default so static builds work seamlessly on GitHub Pages,
    // Cloudflare Pages, Netlify, Vercel, or any subpath without server rewrites.
    base: process.env.VITE_BASE_PATH || './',
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'strandline-static-finalize',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          // 1. Copy any unbundled src/assets if present
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
          // 2. Stamp unique build hash into dist/sw.js so stale caches are purged on deploy (fixes D31)
          const swPath = path.resolve(distDir, 'sw.js');
          if (fs.existsSync(swPath)) {
            const raw = fs.readFileSync(swPath, 'utf8');
            fs.writeFileSync(swPath, raw.replace(/__BUILD_HASH__/g, buildHash), 'utf8');
          }
        },
      },
    ],
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'three'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      target: 'es2022',
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            const norm = id.replace(/\\/g, '/');
            if (norm.includes('node_modules/three')) return 'three';
            if (norm.includes('node_modules/react')) return 'react';
            return undefined;
          },
        },
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
