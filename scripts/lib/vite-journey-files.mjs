import fs from 'node:fs';

/**
 * Serves the files a journey stands in for (its module's `files`), such as data
 * another repository uploads to the CDN. Dev server only, and only when
 * scripts/verify-page.mjs sets JOURNEY_FILES.
 */
export function journeyFiles() {
  return {
    name: 'journey-files',
    apply: 'serve',
    configureServer(server) {
      if (!process.env.JOURNEY_FILES) return;
      const files = JSON.parse(fs.readFileSync(process.env.JOURNEY_FILES, 'utf8'));
      server.middlewares.use((request, response, next) => {
        const file = files[request.url.split('?')[0]];
        if (!file) return next();
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify(file));
      });
    },
  };
}
