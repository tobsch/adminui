import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('./src/admin', import.meta.url));
const distDir = fileURLToPath(new URL('./dist', import.meta.url));

export default defineConfig(() => {
  const target = process.env.AUDIOSERVER_URL ?? 'http://localhost:7090';

  return {
    root: rootDir,
    base: '/admin/',
    publicDir: 'public',
    plugins: [react()],
    build: {
      outDir: distDir,
      emptyOutDir: true,
    },
    server: {
      host: true,
      proxy: {
        '/admin/api': {
          target,
          changeOrigin: true,
          ws: true,
        },
        '/api': {
          target,
          changeOrigin: true,
          ws: true,
        },
      },
    },
  };
});
