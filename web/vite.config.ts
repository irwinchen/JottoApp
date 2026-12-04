import { defineConfig } from 'vite';

// During local dev, /api calls go to the small Node server in scripts/dev-api.ts.
export default defineConfig({
  server: {
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
  build: {
    target: 'es2020',
    cssCodeSplit: false,
  },
});
