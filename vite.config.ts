import { reactRouter } from '@react-router/dev/vite';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { execSync } from 'child_process';
import { readFileSync } from 'fs';
import { mdxPosts, postsIndex } from './scripts/lib/vite-posts.mjs';

// CI plans the release before building and publishes it only after deployment.
// Local builds use the last published package.json version.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'));

// Short commit hash for build traceability; empty when git is unavailable.
function getGitCommit() {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return '';
  }
}

// Strip trailing slash then add one so base is always "https://cdn.example.com/"
const cdnUrl = process.env.VITE_CDN_URL?.replace(/\/?$/, '/');

export default defineConfig({
  // Concurrent journey servers must not replace each other's optimized dependencies.
  cacheDir: process.env.JOURNEY_VITE_CACHE,
  base: cdnUrl ?? '/',
  resolve: { tsconfigPaths: true },
  plugins: [mdxPosts(), postsIndex(), tailwindcss(), reactRouter()],
  define: {
    __APP_VERSION__: JSON.stringify(process.env.APP_VERSION ?? pkg.version),
    __GIT_COMMIT__: JSON.stringify(getGitCommit()),
  },
  ssr: {
    // Bundle these UI dependencies in the Vite SSR build. The final Lambda
    // packaging step bundles the remaining server npm imports with esbuild.
    noExternal: ['chessground', 'd3-geo', 'd3-array', 'topojson-client'],
  },
  build: {
    rollupOptions: {
      external: ['@react-router/node', 'remix-utils/client-only'],
    },
  },
});
