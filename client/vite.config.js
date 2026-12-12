import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Dev: the client calls relative `/api/*`, proxied to the Express server so the
// refresh-token cookie stays same-origin.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET || 'http://localhost:4000',
        changeOrigin: true,
        ws: true, // live notifications socket at /api/ws
      },
    },
  },
});
