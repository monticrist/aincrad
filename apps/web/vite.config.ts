import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.PORT ?? 5180),
    // `npm run dev:lan`: reachable from other machines on the same network for QA.
    host: process.env.ALLOW_LAN === 'true' ? '0.0.0.0' : undefined,
    strictPort: true,
    proxy: { '/api': { target: process.env.API_TARGET ?? 'http://localhost:8787', changeOrigin: false } },
  },
  build: { outDir: 'dist', sourcemap: true },
});
