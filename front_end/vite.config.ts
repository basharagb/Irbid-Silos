/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';

// The browser only ever talks to this origin; Vite forwards /api to the Irbid
// backend (backend/replica-backend-node-js, port 3000 by default), so there are no
// CORS problems. Set VITE_API_TARGET in .env.local when the backend runs elsewhere.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.VITE_API_TARGET || 'http://localhost:3000';
  const port = Number(env.VITE_PORT || 5180);

  // Public demo build (GitHub Pages): served under /<repo>/, data from demo-data/snapshot.json.
  const demo = env.VITE_DEMO === 'true';
  const snapshotFile = path.resolve(__dirname, 'demo-data/snapshot.json');
  let demoMeta: unknown = null;
  if (demo) {
    if (!existsSync(snapshotFile)) throw new Error('VITE_DEMO=true needs demo-data/snapshot.json — run: node scripts/make-demo-snapshot.mjs');
    const snap = JSON.parse(readFileSync(snapshotFile, 'utf8'));
    demoMeta = { capturedAt: snap.capturedAt, newestReading: snap.newestReading, database: snap.database };
  }
  const base = demo ? env.VITE_BASE || '/Irbid-Silos/' : '/';

  const proxy: Record<string, ProxyOptions> = {
    '/api': {
      target: apiTarget,
      changeOrigin: true,
      secure: false,
      rewrite: (p) => p.replace(/^\/api/, ''),
    },
  };

  // Never let the dev/preview server or the browser keep a stale copy of the app.
  const headers = { 'Cache-Control': 'no-store' };

  return {
    base,
    define: { __DEMO__: JSON.stringify(demo), __DEMO_META__: JSON.stringify(demoMeta) },
    plugins: [
      react(),
      // GitHub Pages has no SPA fallback: serve the app for deep links like /Irbid-Silos/alerts too
      {
        name: 'spa-404',
        apply: 'build',
        closeBundle() {
          const dist = path.resolve(__dirname, 'dist');
          if (demo && existsSync(path.join(dist, 'index.html'))) copyFileSync(path.join(dist, 'index.html'), path.join(dist, '404.html'));
        },
      },
    ],
    resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
    server: { host: true, port, proxy, headers },
    preview: { host: true, port, proxy, headers },
    test: { environment: 'node', include: ['src/**/*.test.ts'] },
  };
});
