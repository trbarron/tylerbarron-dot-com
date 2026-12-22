import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Vite 8 resolves tsconfig `paths` natively; this replaces the
  // vite-tsconfig-paths plugin, which Vite now warns is redundant.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./tests/setup.ts'],
    // tests/live asks real services, so it has a command of its own: npm run check:live.
    include: process.env.LIVE_CHECKS ? ['tests/live/*.test.ts'] : ['tests/**/*.test.{ts,tsx}'],
    exclude: process.env.LIVE_CHECKS ? [] : ['tests/live/**'],
    // Model and property tests are seconds of pure CPU, and the files share it.
    testTimeout: 30_000,
  },
});
