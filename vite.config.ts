import { defineConfig } from 'vite';

// Relative base so the build works on GitHub Pages sub-paths and static hosts.
export default defineConfig({
  base: './',
  build: { target: 'es2022', sourcemap: true },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
} as Parameters<typeof defineConfig>[0]);
