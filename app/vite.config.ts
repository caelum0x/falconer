import react from '@vitejs/plugin-react';
import {defineConfig} from 'vite';

const engine = process.env.FALCONER_ENGINE ?? 'http://localhost:8787';
const proxy = {'/api': engine, '/relay': engine};

export default defineConfig({
  plugins: [react()],
  define: {global: 'globalThis'},
  server: {host: 'localhost', port: 5173, proxy},
  preview: {proxy},
  build: {outDir: 'dist', chunkSizeWarningLimit: 1500},
});
