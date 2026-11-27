import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The browser talks to Vite on one origin; Vite forwards API and socket requests.
// This avoids port/localhost CORS mix-ups during development.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    host: '0.0.0.0',
    proxy: {
      '/api': 'http://127.0.0.1:4000',
      '/socket.io': { target: 'http://127.0.0.1:4000', ws: true }
    }
  }
});
