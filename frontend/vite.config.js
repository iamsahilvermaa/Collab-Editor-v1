import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createReadStream, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

// Dev:   npm run dev  -> http://localhost:5173 (proxies /api and /ws to Spring on 8080)
// Build: npm run build -> writes into Spring's static folder, served at
//        http://localhost:8080/app/index.html
const BACKEND = 'http://localhost:8080';

// Tesseract requests stable language filenames. Serve the exact npm-pinned files locally
// in dev and include them in the existing Spring static build; no third-party runtime requests.
const require = createRequire(import.meta.url);
function localOcrData() {
  const paths = Object.fromEntries(['eng', 'hin'].map(lang => {
    const folder = resolve(require.resolve(`@tesseract.js-data/${lang}/package.json`), '..');
    const name = `${lang}.traineddata.gz`;
    return [name, resolve(folder, '4.0.0_best_int', name)];
  }));
  return {
    name: 'codocs-local-ocr-data',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const prefix = `${server.config.base}ocr-data/`;
        const url = req.url?.split('?')[0] || '';
        if (!url.startsWith(prefix)) return next();
        const key = url.slice(prefix.length);
        if (!Object.hasOwn(paths, key)) { res.statusCode = 404; return res.end(); }
        res.setHeader('Content-Type', 'application/octet-stream');
        createReadStream(paths[key]).on('error', () => res.destroy()).pipe(res);
      });
    },
    generateBundle() {
      for (const [name, file] of Object.entries(paths)) {
        this.emitFile({ type: 'asset', fileName: `ocr-data/${name}`, source: readFileSync(file) });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), localOcrData()],
  base: '/app/',
  build: {
    outDir: '../backend/src/main/resources/static/app',
    emptyOutDir: true,
  },
  server: {
    proxy: {
      '/api': { target: BACKEND, changeOrigin: true },
      // The server checks the Origin header on WebSocket handshakes, so the
      // dev proxy presents the backend's own origin.
      '/ws': {
        target: BACKEND,
        ws: true,
        changeOrigin: true,
        headers: { Origin: BACKEND },
      },
    },
  },
});
