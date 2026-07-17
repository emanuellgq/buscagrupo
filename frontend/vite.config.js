import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Proxy /api para o back-end em dev, evitando CORS.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
