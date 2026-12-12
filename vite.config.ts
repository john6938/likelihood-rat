/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

// The default './' makes the build work from any folder (it is served from https://jb11.org/likelihood-rat/).
// Override with: BASE_PATH=/some/path/ npm run build
export default defineConfig({
  base: process.env.BASE_PATH ?? './',
  worker: { format: 'es' },
  // Polling is needed for file watching when the project lives on a Windows drive under WSL.
  server: { watch: { usePolling: true, interval: 300 } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
