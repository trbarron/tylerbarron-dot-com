import { reactRouter } from '@react-router/dev/vite';
import babel from '@rolldown/plugin-babel';
import { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { execSync } from 'child_process';
import { latestVersion } from './scripts/lib/version.mjs';
import { journeyFiles } from './scripts/lib/vite-journey-files.mjs';
import { mdxPosts, postsIndex } from './scripts/lib/vite-posts.mjs';

// CI plans the release before building and publishes it only after deployment.
// Local builds use the newest release tag.
const appVersion = process.env.APP_VERSION ?? latestVersion(import.meta.dirname) ?? '0.0.0-dev';

function getGitCommit() {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return '';
  }
}

const cdnUrl = process.env.VITE_CDN_URL?.replace(/\/?$/, '/');

export default defineConfig({
  // Concurrent journey servers must not replace each other's optimized dependencies.
  cacheDir: process.env.JOURNEY_VITE_CACHE,
  base: cdnUrl ?? '/',
  resolve: { tsconfigPaths: true },
  plugins: [
    mdxPosts(),
    postsIndex(),
    tailwindcss(),
    reactRouter(),
    babel({
      // Keep Rolldown's runtime exclusion (from @rolldown/plugin-babel defaults) and skip the prebuilt Showdown bundle.
      exclude: [/[\\/]node_modules[\\/]/, /\0rolldown\/runtime\.js/, /cup-engine\.client\.js$/],
      presets: [reactCompilerPreset()],
    }),
    journeyFiles(),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __GIT_COMMIT__: JSON.stringify(getGitCommit()),
  },
  ssr: {
    // Bundle these UI dependencies in the Vite SSR build. The final Lambda
    // packaging step bundles the remaining server npm imports with esbuild.
    noExternal: ['chessground', 'd3-geo', 'd3-array', 'topojson-client'],
  },
  build: {
    rollupOptions: {
      external: ['@react-router/node'],
    },
  },
});
