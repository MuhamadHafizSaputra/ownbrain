import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@second-brain/core': path.resolve(__dirname, '../../packages/core/src/schema.ts'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4747',
        changeOrigin: true,
      },
      '/assets': {
        target: 'http://127.0.0.1:4747',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (
            normalized.includes('vite/preload-helper') ||
            normalized.includes('commonjsHelpers')
          ) {
            return 'react-vendor';
          }
          if (
            !normalized.includes('/node_modules/') ||
            normalized.endsWith('.css') ||
            normalized.includes('.css?')
          ) {
            return undefined;
          }
          if (normalized.includes('/node_modules/@fullcalendar/')) {
            return 'fullcalendar-vendor';
          }
          if (
            normalized.includes('/node_modules/@blocknote/') ||
            normalized.includes('/node_modules/@mantine/') ||
            normalized.includes('/node_modules/prosemirror') ||
            normalized.includes('/node_modules/@tiptap/') ||
            normalized.includes('/node_modules/tiptap')
          ) {
            return 'blocknote-vendor';
          }
          if (
            normalized.includes('/node_modules/react/') ||
            normalized.includes('/node_modules/react-dom/') ||
            normalized.includes('/node_modules/scheduler/')
          ) {
            return 'react-vendor';
          }
          return undefined;
        },
      },
    },
  },
});
