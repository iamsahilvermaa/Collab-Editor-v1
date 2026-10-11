import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev:   npm run dev  -> http://localhost:5173 (proxies /api and /ws to Spring on 8080)
// Build: npm run build -> writes into Spring's static folder, served at
//        http://localhost:8080/app/index.html
const BACKEND = 'http://localhost:8080';

export default defineConfig({
  plugins: [react()],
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
