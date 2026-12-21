import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Vite 8 resolves tsconfig `paths` natively; this replaces the
  // vite-tsconfig-paths plugin, which Vite now warns is redundant.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
