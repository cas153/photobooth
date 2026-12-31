/// <reference types="vitest/config" />
import { defineConfig, type UserConfigFnObject } from 'vite';
import react from '@vitejs/plugin-react';

// Dev server proxies API + content to the Fastify backend (port 8080).
// `--mode demo` produces a relative-path static build for the headless demo.
const config: UserConfigFnObject = defineConfig(({ mode }) => ({
  base: mode === 'demo' ? './' : '/',
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8080',
      '/photos': 'http://localhost:8080',
      '/backgrounds': 'http://localhost:8080',
      '/stickers': 'http://localhost:8080',
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
}));

export default config;