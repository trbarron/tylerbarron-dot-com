import { defineConfig } from 'vitest/config';
import { postsIndex } from './scripts/lib/vite-posts.mjs';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  // Serves virtual:posts-index, so tests can load app/utils/posts.server.ts.
  plugins: [postsIndex()],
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
