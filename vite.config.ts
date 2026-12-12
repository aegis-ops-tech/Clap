import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { clapPwa } from './build/pwa-plugin.ts';

export default defineConfig({
  // Relative base: the app works from any folder of a static host.
  base: './',
  plugins: [react(), clapPwa()],
  build: { target: 'es2022', sourcemap: false },
  // Module workers so they can share chunks with the app.
  worker: { format: 'es' },
  preview: { port: 4173, strictPort: true },
});
