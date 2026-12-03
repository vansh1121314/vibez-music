import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { handleMusicApi } from './server/saavn.js';

const BUILD_ID = Date.now().toString();

function vibezApiAndPwaPlugin() {
  return {
    name: 'vibez-api-and-pwa',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url?.startsWith('/version.json')) {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          return res.end(JSON.stringify({ version: BUILD_ID }));
        }
        if (!req.url?.startsWith('/api/music')) return next();
        try {
          const url = new URL(req.url, 'http://localhost');
          if (url.searchParams.get('action') === 'stream') {
            const target = url.searchParams.get('url');
            if (!target || !target.includes('saavncdn.com')) { res.statusCode = 400; return res.end('Invalid URL'); }
            const fetchHeaders = req.headers.range ? { Range: req.headers.range } : {};
            const upstream = await fetch(target, { headers: fetchHeaders });
            res.statusCode = upstream.status;
            res.setHeader('Access-Control-Allow-Origin', '*');
            for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
              const val = upstream.headers.get(h);
              if (val) res.setHeader(h, val);
            }
            return res.end(Buffer.from(await upstream.arrayBuffer()));
          }
          const payload = await handleMusicApi(url.searchParams);
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(payload));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err.message }));
        }
      });
    },
    closeBundle() {
      const distDir = path.resolve('dist');
      if (!fs.existsSync(distDir)) return;
      fs.writeFileSync(
        path.join(distDir, 'version.json'),
        JSON.stringify({ version: BUILD_ID })
      );
      const swCode = `const CACHE_NAME = 'vibez-${BUILD_ID}';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});
self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('fetch', () => {});`;
      fs.writeFileSync(path.join(distDir, 'sw.js'), swCode);
    },
  };
}

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(BUILD_ID) },
  plugins: [react(), tailwindcss(), vibezApiAndPwaPlugin()],
});
